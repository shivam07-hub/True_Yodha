from pydantic import BaseModel


class XPBalanceResponse(BaseModel):
    balance: int


class CoinHistoryItem(BaseModel):
    id: int
    delta: int
    balance_after: int
    action: str
    label: str
    created_at: str
    job_id: str | None = None


class CoinHistoryResponse(BaseModel):
    balance: int
    items: list[CoinHistoryItem]
    has_more: bool
    next_before_id: int | None = None
