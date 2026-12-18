/** What each function does, for the function list and the suggestions while typing. */
export const FUNCTION_HELP: [group: string, items: [name: string, use: string, about: string][]][] = [
  [
    "Maths",
    [
      ["SUM", "SUM(A1:A10)", "Adds numbers"],
      ["AVERAGE", "AVERAGE(A1:A10)", "Mean of numbers"],
      ["MIN", "MIN(A1:A10)", "Smallest number"],
      ["MAX", "MAX(A1:A10)", "Largest number"],
      ["MEDIAN", "MEDIAN(A1:A10)", "Middle number"],
      ["PRODUCT", "PRODUCT(A1:A10)", "Multiplies numbers"],
      ["ROUND", "ROUND(A1, 2)", "Rounds to a number of digits"],
      ["ROUNDUP", "ROUNDUP(A1, 0)", "Rounds away from zero"],
      ["ROUNDDOWN", "ROUNDDOWN(A1, 0)", "Rounds towards zero"],
      ["INT", "INT(A1)", "Rounds down to a whole number"],
      ["ABS", "ABS(A1)", "Removes the minus sign"],
      ["MOD", "MOD(A1, 2)", "What is left after dividing"],
      ["POWER", "POWER(A1, 2)", "Raises to a power"],
      ["SQRT", "SQRT(A1)", "Square root"],
    ],
  ],
  [
    "Count and conditions",
    [
      ["COUNT", "COUNT(A1:A10)", "Counts numbers"],
      ["COUNTA", "COUNTA(A1:A10)", "Counts filled cells"],
      ["COUNTBLANK", "COUNTBLANK(A1:A10)", "Counts empty cells"],
      ["COUNTIF", 'COUNTIF(A1:A10, ">5")', "Counts cells that meet a condition"],
      ["SUMIF", 'SUMIF(A1:A10, "Paid", B1:B10)', "Adds the cells that meet a condition"],
      ["AVERAGEIF", 'AVERAGEIF(A1:A10, ">0")', "Mean of the cells that meet a condition"],
    ],
  ],
  [
    "Logic",
    [
      ["IF", 'IF(A1>10, "High", "Low")', "One result or another"],
      ["IFERROR", 'IFERROR(A1/B1, "")', "A result to use when a formula fails"],
      ["AND", "AND(A1>0, B1>0)", "True when all are true"],
      ["OR", "OR(A1>0, B1>0)", "True when any is true"],
      ["NOT", "NOT(A1)", "Turns true into false"],
    ],
  ],
  [
    "Look up",
    [
      ["VLOOKUP", "VLOOKUP(D1, A1:C10, 3, FALSE)", "Finds a row and returns one of its columns"],
      ["MATCH", "MATCH(D1, A1:A10, 0)", "Position of a value in a list"],
      ["INDEX", "INDEX(A1:C10, 2, 3)", "The value at a row and column"],
    ],
  ],
  [
    "Text",
    [
      ["CONCAT", 'CONCAT(A1, " ", B1)', "Joins text"],
      ["TEXTJOIN", 'TEXTJOIN(", ", TRUE, A1:A5)', "Joins text with something between"],
      ["LEFT", "LEFT(A1, 3)", "First characters"],
      ["RIGHT", "RIGHT(A1, 3)", "Last characters"],
      ["MID", "MID(A1, 2, 3)", "Characters from the middle"],
      ["LEN", "LEN(A1)", "How many characters"],
      ["TRIM", "TRIM(A1)", "Removes extra spaces"],
      ["SUBSTITUTE", 'SUBSTITUTE(A1, "old", "new")', "Replaces text"],
      ["UPPER", "UPPER(A1)", "Capital letters"],
      ["LOWER", "LOWER(A1)", "Small letters"],
      ["PROPER", "PROPER(A1)", "Capital first letters"],
    ],
  ],
  [
    "Dates",
    [
      ["TODAY", "TODAY()", "Today’s date"],
      ["DAYS", "DAYS(B1, A1)", "Days between two dates (YYYY-MM-DD)"],
    ],
  ],
];
export const ALL_FUNCTIONS = FUNCTION_HELP.flatMap(([, items]) => items);
