# TDD sources

What each source contributes to the `tdd` skill.

| Source | Date | Used for |
|---|---|---|
| Kent Beck, [Canon TDD](https://newsletter.kentbeck.com/p/canon-tdd) | 2023-12-11 | The loop: test list, one test at a time, pass, optional refactor, repeat. Interface vs. implementation decisions. Named mistakes: converting the whole list to tests up front, tests without assertions, deleting assertions, copying actual into expected, refactoring while making a test pass, over-refactoring, abstracting too soon. "Start over in a different order." Stop when fear turns into boredom. |
| Kent Beck, *Test-Driven Development: By Example* (Addison-Wesley, 2002) | 2002 | Green strategies: Fake It, Triangulate, Obvious Implementation. "Make it run, then make it right." |
| Martin Fowler, [Test Driven Development](https://martinfowler.com/bliki/TestDrivenDevelopment.html) | 2005, updated 2023-12-11 | Test list as a preliminary step; test order is a skill; neglecting refactoring is the most common mistake; TDD produces self-testing code. |
| Mark Seemann, [A red-green-refactor checklist](https://blog.ploeh.dk/2019/10/21/a-red-green-refactor-checklist/) | 2019-10-21 | RED checklist: did you run it, did it fail, on an assertion, on the expected assertion. Keep the checklist short. |
| Robert C. Martin, [The Cycles of TDD](https://blog.cleancoder.com/uncle-bob/2014/12/17/TheCyclesOfTDD) | 2014-12-17 | The three laws (nano-cycle). Specific/generic: "as the tests get more specific, the code gets more generic." Getting stuck means the code is too specific; back up. |
| Robert C. Martin, [The Transformation Priority Premise](https://blog.cleancoder.com/uncle-bob/2013/05/27/TheTransformationPriorityPremise.html) | 2013-05-27 (first 2010) | Ordered list of transformations; prefer higher-priority ones; pick tests that need them; back up when a low-priority one seems necessary. Martin says the list is tentative. |
| This project's own practice (formerly in `CLAUDE.md`) | — | The guard step: after each test, only the target test may change from failing to passing. Test commands. |

Beck states that Canon TDD describes his workflow and is not the only correct way.
The skill follows it as the default because it is the most precise published
description of the practice.
