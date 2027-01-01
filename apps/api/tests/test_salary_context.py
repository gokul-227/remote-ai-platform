import pytest

from app.domains.jobs.derive import salary_from_text


@pytest.mark.parametrize(
    "label",
    [
        "Salary",
        "Base pay",
        "Compensation",
        "Hourly wage",
        "Contract rate",
        "OTE",
        "Gehalt",
        "Grundgehalt",
        "Salaire",
        "Salario",
        "Salário",
        "Vergütung",
        "Wages",
        "Salaris",
        "Stipendio",
        "Remuneration",
        "Earnings",
        "We pay",
        "Rémunération",
        "Lohn",
    ],
)
@pytest.mark.parametrize("amount", ["€60k", "GBP 60000", "$60,000"])
def test_pay(label, amount):
    assert salary_from_text(f"{label}: {amount} per year") is not None


@pytest.mark.parametrize(
    "label",
    [
        "Manage",
        "Managing",
        "Managed",
        "Ad spend",
        "Budget",
        "Revenue",
        "Funding",
        "Raised",
        "ARR",
        "Sign-on bonus",
        "Signing bonus",
        "Stipend",
        "Learning allowance",
        "Bonus",
        "Spend",
        "Sales",
        "Investment",
        "Turnover",
        "Marketing budget",
        "Costs",
        "Umsatz",
        "Presupuesto",
        "Dépenses",
        "Sales target",
        "Expenses",
    ],
)
def test_non_pay(label):
    assert salary_from_text(f"{label}: $50,000 per year") is None
    assert salary_from_text(f"Pay $50 per hour. {label}: $90 per hour") == (50, 50, "USD", "hour")


def test_separate_amounts():
    assert salary_from_text("Budget $60k; salary £45 per hour") == (45, 45, "GBP", "hour")
    assert salary_from_text("$60k per year") is None
