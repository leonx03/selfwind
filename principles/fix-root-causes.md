---
name: fix-root-causes
when: when you fix a bug, a failing test or a reason a review gave.
---
# Fix root causes

Find the cause before you fix. Read the evidence first, then the code it leads to. Keep reading until you can name the line that goes wrong and say why it goes wrong.

Fix it once, where it starts, not where it shows. A patch at the symptom hides the cause and lets it return.

Look at every caller of what you change. A fix in one place can break another caller that relied on the old behaviour.
