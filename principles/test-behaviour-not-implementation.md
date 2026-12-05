---
name: test-behaviour-not-implementation
when: when you write, plan or review a test.
---
# Test behaviour, not implementation

A test checks what a caller or a user sees, not the steps inside the code.

It fails when the behaviour breaks. It keeps passing when the code is refactored and the behaviour stays the same.

Keep one rule per test, and let the test name say the rule.
