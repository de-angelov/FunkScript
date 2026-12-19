// id, task, [single input, expected output] pairs, optional result adapter
export const tasks = [
  [
    "trim",
    "Trim both ends of a String.",
    [
      ["  cat ", "cat"],
      ["  ", ""],
      ["x y", "x y"],
    ],
  ],
  [
    "guest",
    "Trim a String and default blank input to guest.",
    [
      [" x ", "x"],
      [" ", "guest"],
      ["", "guest"],
    ],
  ],
  [
    "initials",
    "Uppercase the first character of each nonblank trimmed String in an array and concatenate.",
    [
      [[" ada", "", "Bob "], "AB"],
      [[], ""],
      [["test", " a"], "TA"],
    ],
  ],
  [
    "positive",
    "Keep strictly positive numbers from an array, preserving order.",
    [
      [
        [-2, 0, 4, 3],
        [4, 3],
      ],
      [[], []],
      [
        [1, 1],
        [1, 1],
      ],
    ],
  ],
  [
    "squares",
    "Sum squares of a Number array.",
    [
      [[-2, 3], 13],
      [[], 0],
      [[0, 5], 25],
    ],
  ],
  [
    "first",
    "Return first number in an array or -1.",
    [
      [[], -1],
      [[0, 1], 0],
      [[3], 3],
    ],
  ],
  [
    "average",
    "Return arithmetic mean of a Number array or zero for empty.",
    [
      [[], 0],
      [[0, 3], 1.5],
      [[-5, 1], -2],
    ],
  ],
  [
    "unique",
    "Deduplicate a String array, preserving first occurrences.",
    [
      [
        ["b", "a", "b"],
        ["b", "a"],
      ],
      [[], []],
      [
        ["x", "X"],
        ["x", "X"],
      ],
    ],
  ],
  [
    "clamp",
    "Clamp a Number to the closed interval 0 to 100.",
    [
      [-1, 0],
      [1.5, 1.5],
      [103, 100],
      [0, 0],
    ],
  ],
  [
    "grade",
    "Return A for scores >=90, B for >=80, else C.",
    [
      [90, "A"],
      [89, "B"],
      [80, "B"],
      [79, "C"],
    ],
  ],
  [
    "evenodd",
    "Return even or odd for an integer, including negatives.",
    [
      [0, "even"],
      [-3, "odd"],
      [2, "even"],
    ],
  ],
  [
    "fizz",
    "FizzBuzz for one positive integer. Return FizzBuzz, Fizz, Buzz, or its decimal String.",
    [
      [3, "Fizz"],
      [5, "Buzz"],
      [15, "FizzBuzz"],
      [7, "7"],
    ],
  ],
  [
    "factorial",
    "Factorial of a nonnegative integer.",
    [
      [0, 1],
      [1, 1],
      [5, 120],
    ],
  ],
  [
    "reverse",
    "Reverse an array of numbers without modifying it.",
    [
      [
        [1, 2],
        [2, 1],
      ],
      [[], []],
      [
        [1, 5, 3],
        [3, 5, 1],
      ],
    ],
  ],
  [
    "toggle",
    "Define a Todo schema with title String and done Boolean. Return a copy with done inverted.",
    [
      [
        { title: "x", done: false },
        { title: "x", done: true },
      ],
      [
        { title: "y", done: true },
        { title: "y", done: false },
      ],
    ],
  ],
  [
    "rename",
    "Define a User schema with name String and id Number. Return a copy with trimmed name.",
    [
      [
        { id: 7, name: " abc " },
        { id: 7, name: "abc" },
      ],
      [
        { id: 2, name: " " },
        { id: 2, name: "" },
      ],
    ],
  ],
  [
    "decode",
    "Use Schema to check if Unknown is a String, without coercion.",
    [
      ["", true],
      [1, false],
      [null, false],
      ["abc", true],
    ],
  ],
  [
    "record",
    "Use Schema to decode Unknown as a record with name String. Return its name or guest.",
    [
      [{ name: "Ana" }, "Ana"],
      [{}, "guest"],
      [{ name: 2 }, "guest"],
      [null, "guest"],
    ],
  ],
  [
    "status",
    "Map an HTTP status Number to success for 2xx, retry for 5xx and other otherwise.",
    [
      [199, "other"],
      [200, "success"],
      [299, "success"],
      [300, "other"],
      [500, "retry"],
      [600, "other"],
    ],
  ],
  [
    "route",
    "Map path String / to home, /login to login and all others to missing using match.",
    [
      ["/", "home"],
      ["/login", "login"],
      ["/login/", "missing"],
    ],
  ],
  [
    "effect",
    "Return an Effect that doubles a Number.",
    [
      [0, 0],
      [-4, -8],
      [3, 6],
    ],
    "effect",
  ],
  [
    "recover",
    "Fail with a named Empty error for a blank trimmed String in a helper. Recover in solve, returning an Effect of guest or the trimmed name.",
    [
      [" x ", "x"],
      ["  ", "guest"],
    ],
    "effect",
  ],
  [
    "service",
    "Define and provide a Greeter service. Return a runnable Effect greeting a String as Hello, NAME!",
    [
      ["Ada", "Hello, Ada!"],
      ["X", "Hello, X!"],
    ],
    "effect",
  ],
  [
    "batch",
    "Use Effect.forEach to return an Effect of the lengths of an array of strings.",
    [
      [
        ["ab", "", "c"],
        [2, 0, 1],
      ],
      [[], []],
    ],
    "effect",
  ],
  [
    "parse",
    "Parse a String of ASCII digits as Number. Reject blanks, whitespace, fractions and trailing letters with -1.",
    [
      ["003", 3],
      ["", -1],
      ["2x", -1],
      [" 2", -1],
      ["2.1", -1],
      ["0", 0],
    ],
  ],
  [
    "jsx",
    "Return a JSX strong element containing the input String as text. Use .funx.",
    [
      ["Ada", ["strong", "Ada"]],
      ["<x>", ["strong", "<x>"]],
    ],
    "jsx",
  ],
  [
    "repair-bind",
    "Fix the unbound effect in export solve = (n: Number) => effect { Effect.succeed(n); => n }. Execute and discard the effect, return n.",
    [
      [4, 4],
      [0, 0],
    ],
    "effect",
  ],
  [
    "repair-map",
    "Fix export solve = (xs: Unknown) => xs |> map((n) => n + 1) by typing xs as an array of numbers.",
    [
      [
        [1, -1],
        [2, 0],
      ],
      [[], []],
    ],
  ],
  [
    "repair-match",
    "Complete an incomplete match on a String. red maps to stop, green to go, all others to wait.",
    [
      ["red", "stop"],
      ["green", "go"],
      ["yellow", "wait"],
    ],
  ],
  [
    "refactor",
    "Replace an imperative loop with a pipeline. Trim a String array, discard blanks and join with a comma without spaces.",
    [
      [[" a ", "", " b"], "a,b"],
      [[], ""],
      [[" ", "x"], "x"],
    ],
  ],
];
