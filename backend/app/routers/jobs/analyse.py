
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.deps import Principal, get_principal
from app.repositories.jobs import JobsRepository, get_token_jobs_repository
from app.services import job_matcher

router = APIRouter()


# Upper bound on one fit-batch request. The /intel drill only ever shows a
# single company's open roles (~6–20); the cap stops a crafted request from
# scanning the whole job table through this free, no-charge endpoint.
FIT_BATCH_MAX = 50

class FitBatchRequest(BaseModel):
    job_ids: list[str] = Field(default_factory=list)


class FitItem(BaseModel):
    job_id: str
    overlap_score: float
    matched_skills: list[str]
    matched_count: int
    total_skills: int


class FitBatchResponse(BaseModel):
    fits: list[FitItem]


@router.post("/fit-batch", response_model=FitBatchResponse)
async def fit_batch(
    body: FitBatchRequest,
    principal: Principal = Depends(get_principal),
    repo: JobsRepository = Depends(get_token_jobs_repository),
) -> FitBatchResponse:
    """Deterministic fit % for a set of jobs against the caller's CV skills.

    Powers the logged-in /intel drill — `job_matcher.overlap`, the same number
    the job's card shows before the brain lands. No LLM, no charge, no
    persist: pure read + arithmetic. Jobs absent from job_skills (no taxonomy
    rows) are omitted from the response rather than reported as 0% — a missing
    skill map is "unknown fit", not "no fit".
    """
    job_ids = list(dict.fromkeys(body.job_ids))  # de-dup, preserve order
    if not job_ids:
        return FitBatchResponse(fits=[])
    if len(job_ids) > FIT_BATCH_MAX:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Too many job_ids; max {FIT_BATCH_MAX} per request.",
        )

    skill_rows = repo.get_all_job_skill_rows(job_ids=job_ids)
    rows_by_job: dict[str, list[dict]] = {}
    for row in skill_rows:
        jid = row.get("job_id")
        if jid:
            rows_by_job.setdefault(str(jid), []).append(row)

    user_skill_map = repo.get_user_skill_map(principal.id)
    user_lower = {k.lower(): v for k, v in user_skill_map.items()}
    from app.services.matching.paper_facts import skills_lines_for
    paper_skills = skills_lines_for(repo, principal.id, job_ids)

    fits: list[FitItem] = []
    for jid in job_ids:
        rows = rows_by_job.get(jid)
        if not rows:
            continue
        score, matched, missing = job_matcher.overlap(
            rows, user_lower, paper_skills=paper_skills.get(jid),
        )
        fits.append(FitItem(
            job_id=jid,
            overlap_score=score,
            matched_skills=matched,
            matched_count=len(matched),
            total_skills=len(matched) + len(missing),
        ))
    return FitBatchResponse(fits=fits)
