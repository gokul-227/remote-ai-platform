"""RAP-F-058: question types are checked server-side; forms are reusable; old text questions still work."""

import pytest
from httpx import AsyncClient
from pydantic import ValidationError
from test_applications import _company_job_and_engineer
from test_screening_attachments import _file_for, _set_questions

from app.domains.jobs.schemas import ScreeningQuestion

FORMS = "/api/v1/companies/me/application-forms"
TYPED = [
    {"id": "tz", "question": "Which time zone?", "type": "choice", "options": ["Europe", "Americas", "Asia"]},
    {"id": "yrs", "question": "Years with Go?", "type": "number", "min_value": 0, "max_value": 50},
    {"id": "visa", "question": "Can you work from the EU?", "type": "yes_no"},
    {"id": "cv", "question": "Your CV", "type": "file", "required": False},
    {"id": "why", "question": "Why this role?", "required": False},
]


def test_question_shapes():
    for bad in (
        {"id": "a", "question": "Pick one", "type": "choice", "options": ["Only"]},
        {"id": "a", "question": "Pick one", "type": "choice", "options": ["A", "a"]},
        {"id": "a", "question": "Free text", "options": ["A", "B"]},
        {"id": "a", "question": "Years?", "type": "number", "min_value": 5, "max_value": 1},
        {"id": "a", "question": "Yes?", "type": "yes_no", "max_value": 1},
        {"id": "a", "question": "Kind?", "type": "date"},
    ):
        with pytest.raises(ValidationError):
            ScreeningQuestion(**bad)
    # A question stored before types existed reads as a text question.
    assert ScreeningQuestion(id="q1", question="Notice period?").type == "text"


@pytest.mark.asyncio
async def test_each_type_is_validated_on_apply(client: AsyncClient):
    co, eng, _, job_id = await _company_job_and_engineer(client, "frm1")
    await _set_questions(job_id, [ScreeningQuestion(**q).model_dump() for q in TYPED])
    url = f"/api/v1/applications/jobs/{job_id}"
    good = {"tz": "europe", "yrs": "7", "visa": "Yes"}

    def answers(**over):
        merged = {**good, **over}
        return {"answers": [{"question_id": k, "answer": v} for k, v in merged.items() if v is not None]}

    for over, msg in (
        ({"tz": "Mars"}, "Choose one of the options"),
        ({"yrs": "seven"}, "Answer with a number"),
        ({"yrs": "nan"}, "Answer with a number"),
        ({"yrs": "51"}, "out of range"),
        ({"visa": "maybe"}, "Answer yes or no"),
        ({"cv": "not-a-file"}, "Choose one of your files"),
        ({"visa": None}, "Please answer"),
    ):
        res = await client.post(url, headers=eng, json=answers(**over))
        assert res.status_code == 422, over
        assert msg in res.text, (over, res.text)
    # Someone else's file is refused like an attachment.
    other = await _file_for("co-frm1@example.com")
    assert (await client.post(url, headers=eng, json=answers(cv=other))).status_code == 422

    cv = await _file_for("eng-frm1@example.com")
    ok = await client.post(url, headers=eng, json=answers(cv=cv))
    assert ok.status_code == 201, ok.text
    body = ok.json()
    stored = {a["question_id"]: a["answer"] for a in body["answers"]}
    assert stored == {"tz": "Europe", "yrs": "7", "visa": "yes", "cv": cv}
    assert body["attachment_ids"] == [cv]  # the reviewer opens it like any attachment


@pytest.mark.asyncio
async def test_form_library_and_attaching_to_jobs(client: AsyncClient):
    co, eng, _, job_id = await _company_job_and_engineer(client, "frm2")
    res = await client.post(FORMS, headers=co, json={"name": " Engineering  basics ", "questions": TYPED})
    assert res.status_code == 201, res.text
    form = res.json()
    assert form["name"] == "Engineering basics"
    assert (await client.post(FORMS, headers=co, json={"name": "engineering basics", "questions": TYPED})).status_code == 409
    six = [{"id": f"q{i}", "question": "Question?"} for i in range(6)]
    assert (await client.post(FORMS, headers=co, json={"name": "Long", "questions": six})).status_code == 422
    three_files = [{"id": f"f{i}", "question": "A file", "type": "file"} for i in range(3)]
    assert (await client.post(FORMS, headers=co, json={"name": "Files", "questions": three_files})).status_code == 422

    attach = await client.post(f"/api/v1/applications/jobs/{job_id}/form", headers=co, json={"form_id": form["id"]})
    assert attach.status_code == 200, attach.text
    assert [q["id"] for q in attach.json()] == [q["id"] for q in TYPED]
    job = (await client.get(f"/api/v1/jobs/{job_id}")).json()
    assert [q["type"] for q in job["screening_questions"]] == ["choice", "number", "yes_no", "file", "text"]

    # Editing the form later does not change the job; a job with applications keeps its questions.
    edited = await client.put(f"{FORMS}/{form['id']}", headers=co,
                              json={"name": "Engineering basics", "questions": [{"id": "x", "question": "Only one?"}]})
    assert edited.status_code == 200
    job = (await client.get(f"/api/v1/jobs/{job_id}")).json()
    assert len(job["screening_questions"]) == 5
    await client.post(f"/api/v1/applications/jobs/{job_id}", headers=eng,
                      json={"answers": [{"question_id": "tz", "answer": "Asia"}, {"question_id": "yrs", "answer": "1"},
                                        {"question_id": "visa", "answer": "no"}]})
    again = await client.post(f"/api/v1/applications/jobs/{job_id}/form", headers=co, json={"form_id": form["id"]})
    assert again.status_code == 409

    # Another organisation sees none of it and cannot attach.
    other, _, _, other_job = await _company_job_and_engineer(client, "frm3")
    assert (await client.get(FORMS, headers=other)).json() == []
    assert (await client.post(f"/api/v1/applications/jobs/{other_job}/form", headers=other, json={"form_id": form["id"]})).status_code == 404
    assert (await client.put(f"{FORMS}/{form['id']}", headers=other, json={"name": "x", "questions": TYPED})).status_code == 404
    assert (await client.delete(f"{FORMS}/{form['id']}", headers=co)).status_code == 204
    assert (await client.get(FORMS, headers=co)).json() == []
