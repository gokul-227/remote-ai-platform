"""Money columns (F075): exact to the cent in the database, Decimal in Python.

Responses keep their JSON numbers: schemas declare these fields as float, so a
Decimal read from the column is sent as the same number as before.
"""

from decimal import ROUND_HALF_UP, Decimal
from typing import Any, overload

from sqlalchemy import Numeric, event

# NUMERIC(12, 2): up to 9,999,999,999.99, rounded to the cent by PostgreSQL on write.
Money = Numeric(12, 2, asdecimal=True)
MONEY_MAX = 9_999_999_999.99


@overload
def money(value: float | Decimal) -> Decimal: ...
@overload
def money(value: None) -> None: ...
def money(value: float | Decimal | None) -> Decimal | None:
    """A float or Decimal as an exact amount in cents (half up), as the column stores it."""
    if value is None:
        return None

    exact = value if isinstance(value, Decimal) else Decimal(repr(float(value)))
    return exact.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def exact_money(*attributes: Any) -> None:
    """Store every value assigned to these model attributes as `money(value)`, so a
    float from a request never sits next to a Decimal read from the column."""
    for attribute in attributes:
        event.listen(attribute, "set", _to_money, retval=True)


def _to_money(_target: Any, value: Any, _old: Any, _initiator: Any) -> Any:
    return money(value) if isinstance(value, float | int | Decimal) and not isinstance(value, bool) else value
