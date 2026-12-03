"""Static walk: which API routes can reach a paid AI provider (#68 P0).

Reads the `app` package as source, never imports it, and builds a reference
graph between top-level definitions: a function, a class (all its methods as one
node) or a module-level assignment. An edge is any name the body refers to that
resolves, through imports, to another top-level definition in `app`. A Background
Job enqueued by name (`background.enqueue(lane, "feed_warm", ...)`) is an edge to
the handler registered under that name, because the worker runs it for the press.

A route "reaches AI" when a path leads from its endpoint to anything defined in a
sink module: `llm_provider` (the chat ladder, OpenRouter first) or `embeddings`
(OpenRouter embeddings).

The walk over-approximates on purpose: a reference counts whether or not the
branch runs. A route it flags that makes no AI call on the press gets an exempt
reason in `xp_policy.AI_PRICES`, and the reason says why. It under-approximates
only where the code dispatches by a value it cannot read (a getattr on a string,
a handler chosen at runtime from a dict of names).
"""

from __future__ import annotations

import ast
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path

SINK_MODULES = frozenset({"app.services.llm_provider", "app.services.embeddings"})
ENQUEUE = "app.services.background.dispatch.enqueue"
HANDLER = "app.services.background.dispatch.handler"

Node = tuple[str, str]  # (module, top-level name)
SINK: Node = ("<ai>", "<sink>")


@dataclass
class _Module:
    name: str
    is_package: bool
    tree: ast.Module
    imports: dict[str, str] = field(default_factory=dict)
    defs: dict[str, ast.AST] = field(default_factory=dict)


def _absolute(module: _Module, level: int, target: str | None) -> str:
    base = module.name.split(".")
    if not module.is_package:
        base = base[:-1]
    if level > 1:
        base = base[: len(base) - (level - 1)]
    return ".".join(base + ([target] if target else []))


def _import_map(module: _Module, statements: list[ast.stmt] | list[ast.AST]) -> dict[str, str]:
    found: dict[str, str] = {}
    for stmt in statements:
        if isinstance(stmt, ast.Import):
            for alias in stmt.names:
                if alias.asname:
                    found[alias.asname] = alias.name
                else:
                    head = alias.name.split(".")[0]
                    found[head] = head
        elif isinstance(stmt, ast.ImportFrom):
            source = _absolute(module, stmt.level, stmt.module) if stmt.level else (stmt.module or "")
            for alias in stmt.names:
                if alias.name == "*":
                    continue
                found[alias.asname or alias.name] = f"{source}.{alias.name}"
    return found


def _chain(expr: ast.AST) -> list[str] | None:
    parts: list[str] = []
    while isinstance(expr, ast.Attribute):
        parts.append(expr.attr)
        expr = expr.value
    if not isinstance(expr, ast.Name):
        return None
    parts.append(expr.id)
    return parts[::-1]


class Graph:
    """Top-level definitions of one package and the references between them."""

    def __init__(self, root: Path, package: str = "app") -> None:
        self.modules: dict[str, _Module] = {}
        for path in sorted((root / package).rglob("*.py")):
            rel = path.relative_to(root).with_suffix("")
            is_package = rel.name == "__init__"
            name = ".".join(rel.parts[:-1] if is_package else rel.parts)
            tree = ast.parse(path.read_text(), filename=str(path))
            self.modules[name] = _Module(name=name, is_package=is_package, tree=tree)
        for module in self.modules.values():
            module.imports = _import_map(module, module.tree.body)
            for stmt in module.tree.body:
                if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    module.defs[stmt.name] = stmt
                elif isinstance(stmt, (ast.Assign, ast.AnnAssign)) and stmt.value is not None:
                    targets = stmt.targets if isinstance(stmt, ast.Assign) else [stmt.target]
                    for target in targets:
                        if isinstance(target, ast.Name):
                            module.defs[target.id] = stmt.value
        self.handlers: dict[str, Node] = {}
        for module in self.modules.values():
            for name, node in module.defs.items():
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    for job_type in self._registered_as(module, node):
                        self.handlers[job_type] = (module.name, name)
        self._edges: dict[Node, frozenset[Node]] = {}

    # ── resolution ────────────────────────────────────────────────────────

    def _resolve_dotted(self, dotted: str, depth: int = 0) -> Node | str | None:
        """A dotted path → a definition node, SINK, a module name, or None."""
        if depth > 20:
            return None
        parts = dotted.split(".")
        for cut in range(len(parts), 0, -1):
            head = ".".join(parts[:cut])
            if head not in self.modules:
                continue
            if head in SINK_MODULES:
                return SINK
            rest = parts[cut:]
            if not rest:
                return head
            module = self.modules[head]
            if rest[0] in module.defs:
                return (head, rest[0])
            if rest[0] in module.imports:  # re-export
                return self._resolve_dotted(".".join([module.imports[rest[0]], *rest[1:]]), depth + 1)
            return None
        return None

    def _resolve(self, module: _Module, local: dict[str, str], chain: list[str]) -> Node | str | None:
        head = chain[0]
        if head in local:
            return self._resolve_dotted(".".join([local[head], *chain[1:]]))
        if head in module.defs:
            return (module.name, head)
        if head in module.imports:
            return self._resolve_dotted(".".join([module.imports[head], *chain[1:]]))
        return None

    def _string_value(self, module: _Module, local: dict[str, str], expr: ast.AST) -> str | None:
        if isinstance(expr, ast.Constant) and isinstance(expr.value, str):
            return expr.value
        chain = _chain(expr)
        if chain is None:
            return None
        target = self._resolve(module, local, chain)
        if isinstance(target, tuple) and target != SINK:
            value = self.modules[target[0]].defs[target[1]]
            if isinstance(value, ast.Constant) and isinstance(value.value, str):
                return value.value
        return None

    def _registered_as(self, module: _Module, fn: ast.FunctionDef | ast.AsyncFunctionDef) -> list[str]:
        found = []
        for decorator in fn.decorator_list:
            if not (isinstance(decorator, ast.Call) and decorator.args):
                continue
            chain = _chain(decorator.func)
            if chain is None:
                continue
            target = self._resolve(module, module.imports, chain)
            if target == self._resolve_dotted(HANDLER):
                job_type = self._string_value(module, module.imports, decorator.args[0])
                if job_type:
                    found.append(job_type)
        return found

    def _job_type(self, module: _Module, local: dict[str, str], call: ast.Call) -> str | None:
        for keyword in call.keywords:
            if keyword.arg == "job_type":
                return self._string_value(module, local, keyword.value)
        if len(call.args) >= 2:
            return self._string_value(module, local, call.args[1])
        return None

    # ── edges ─────────────────────────────────────────────────────────────

    def edges(self, node: Node) -> frozenset[Node]:
        if node in self._edges:
            return self._edges[node]
        module = self.modules[node[0]]
        body = module.defs[node[1]]
        local = {**module.imports, **_import_map(module, list(ast.walk(body)))}
        enqueue = self._resolve_dotted(ENQUEUE)
        found: set[Node] = set()
        for sub in ast.walk(body):
            if isinstance(sub, (ast.Name, ast.Attribute)):
                chain = _chain(sub)
                if chain:
                    target = self._resolve(module, local, chain)
                    if isinstance(target, tuple) and target != node:
                        found.add(target)
            if isinstance(sub, ast.Call):
                chain = _chain(sub.func)
                if chain and self._resolve(module, local, chain) == enqueue:
                    job_type = self._job_type(module, local, sub)
                    if job_type in self.handlers:
                        found.add(self.handlers[job_type])
        self._edges[node] = frozenset(found)
        return self._edges[node]

    def path_to_ai(self, start: Node) -> list[Node] | None:
        """The shortest reference path from `start` to a sink, or None."""
        if start[0] not in self.modules or start[1] not in self.modules[start[0]].defs:
            raise KeyError(f"{start[0]}:{start[1]} is not a top-level definition")
        parent: dict[Node, Node | None] = {start: None}
        queue: deque[Node] = deque([start])
        while queue:
            node = queue.popleft()
            for nxt in self.edges(node):
                if nxt in parent:
                    continue
                parent[nxt] = node
                if nxt == SINK:
                    path: list[Node] = []
                    step: Node | None = nxt
                    while step is not None:
                        path.append(step)
                        step = parent[step]
                    return path[::-1]
                queue.append(nxt)
        return None


def endpoint_node(fn: object) -> Node:
    """The top-level definition an endpoint function lives in."""
    qualname = getattr(fn, "__qualname__", "")
    return (getattr(fn, "__module__", ""), qualname.split(".<locals>")[0].split(".")[0])
