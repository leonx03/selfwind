---
name: never-weaken-a-test
when: when a test fails and changing the test looks easier than the code.
---
# Never weaken a test

A failing test is information. It says the code does not do what someone expected.

Do not skip the test. Do not loosen an assertion, and do not delete one. Do not add a special case in the code just for the test.

Change the code. If you believe the test itself is wrong, say why, and let the human decide.
