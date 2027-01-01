from app.domains.jobs.derive import derive_fields, salary_was_guessed


def fields(**kw):
    empty = ("company_name", "location", "is_remote", "job_type", "experience_level", "salary_min",
             "salary_max", "salary_period", "currency")  # fmt: skip
    base = {"title": "Engineer", "description": "", "source": "LEVER", **dict.fromkeys(empty)}
    return derive_fields(**{**base, **kw})


def test_pay_read_from_text_is_recognised():
    text = "You will manage a $500,000 annual budget"
    assert salary_was_guessed(text, 500000, 500000, "USD", "year")
    assert not salary_was_guessed(text, 90000, 120000, "USD", "year")
    assert not salary_was_guessed(text, 500000, 500000, "EUR", "year")
    assert not salary_was_guessed("", None, None, None, None)


def test_employer_pay_is_kept_and_imported_nonsense_is_not():
    odd = {"salary_min": 20, "salary_max": 200, "salary_period": "hour", "currency": "EUR"}
    assert fields(**odd, source="DIRECT").salary_max == 200
    assert fields(**odd).salary_max is None
