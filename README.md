# Jarrabni

"Jarrabni" (جرّبني) means "try me" in Arabic. Students looking for an internship take a realistic coding trial in 3 levels: T1 (fix), T2 (diagnose) and T3 (design). Hidden tests score it, and companies see the work next to the student's explanations.

**See the pictures and try a tiny challenge: https://assilbelaiba.github.io/jarrabni/**

This is an early version, made by a computing student in Tunisia.

## How a trial works
1. **Fix:** you know where the bug is.
2. **Diagnose:** you only get the customer's complaint. Find the cause and explain it.
3. **Design:** the rules change. Choose a solution and defend three decisions.

Any tool is allowed, AI included. Only the hidden tests decide the rank, and a person at the company decides who to meet.

## Run it
You need Node.js 26.

```
npm install
npm start
```

Then open http://localhost:3000.

The hidden tests and the solutions are not in this repo, because anyone could copy them. Without them the pages open, but you can't start a trial or get a score, and `npm test` skips the tests that need them.

## How it is built
Node.js, Express and SQLite, with plain HTML, CSS and JavaScript in the browser. [docs/CODE-TOUR.md](docs/CODE-TOUR.md) explains the code step by step.

## Safety
Students' code runs in a separate process with limits, but not in a full sandbox. Only accept code from people you trust.

Font: Recursive, under the SIL Open Font License (`public/fonts/LICENSE.txt`).
