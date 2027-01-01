import pytest

from app.domains.jobs.derive import derive_fields, not_pay_in_text, salary_from_text


def fields(**kw):
    empty = ("company_name", "location", "is_remote", "job_type", "experience_level", "salary_min",
             "salary_max", "salary_period", "currency")  # fmt: skip
    base = {"title": "Engineer", "description": "", "source": "LEVER", **dict.fromkeys(empty)}
    return derive_fields(**{**base, **kw})


def test_only_other_money_is_distrusted():
    text = "You will manage a $500,000 annual budget. Salary: $90,000 - $120,000 per year."
    assert not_pay_in_text(text, 500000, 500000, "USD")
    assert not not_pay_in_text(text, 90000, 120000, "USD")
    assert not not_pay_in_text(text, 500000, 500000, "EUR")
    assert not not_pay_in_text("", None, None, None)


@pytest.mark.parametrize(("text", "pay"), [
    ("The pay range for this position at the start of employment is expected to be between "
     "$156,000 - $222,000/annually, with OTE", (156000, 222000, "USD", "year")),
    ("the expected starting pay range for a candidate selected for this position is generally within "
     "the range of $88,000 - $114,000 annually. This", (88000, 114000, "USD", "year")),
    ("Compensation & Contract\n\n- USD $315–$320 per week", (315, 320, "USD", "week")),
    ("Competitive Pay: Starting at $22/hour, with bonus opportunities", (22, 22, "USD", "hour")),
    ("Compensation Up to $125+/hr depending on task", (125, 125, "USD", "hour")),
    ("base salary range is between $165,000 and $215,000 annually", (165000, 215000, "USD", "year")),
    ("Salary range: $140,000 - $175,000 per year (bonus eligible)", (140000, 175000, "USD", "year")),
    ("We offer a pay range of $8 to $65 per hour, with the exact rate", (8, 65, "USD", "hour")),
    ("Salary $50,000 and $10,000 annual bonus", None),
    ("School Allowance (Up to €600/month for school aged kids)", None),
    ("Fertility HRA (up to $10,000 per year)", None),
])  # fmt: skip
def test_phrasings_from_live_postings(text, pay):
    assert salary_from_text(text) == pay


def test_mislabelled_period_is_read_from_the_text():
    d = fields(salary_min=70, salary_max=70, salary_period="year", currency="USD",
               description="Compensation: $70/hour")  # fmt: skip
    assert (d.salary_min, d.salary_period) == (70, "hour")
    d = fields(salary_min=43, salary_max=74, salary_period="year", currency="USD",
               description="Pay: $43 per hour - $74 per hour")  # fmt: skip
    assert (d.salary_min, d.salary_max, d.salary_period) == (43, 74, "hour")
    d = fields(salary_min=1, salary_max=150000, salary_period="year", currency="USD",
               description="Pay: $43 per hour")  # fmt: skip
    assert d.salary_min is None


def test_employer_pay_is_kept_and_imported_nonsense_is_not():
    odd = {"salary_min": 20, "salary_max": 400, "salary_period": "hour", "currency": "EUR"}
    assert fields(**odd, source="DIRECT").salary_max == 400
    assert fields(**odd).salary_max is None
