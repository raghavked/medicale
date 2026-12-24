#!/usr/bin/env python3
"""Correct lines of a content file by number, all at once, and check the file again.

    fix.py content/cards/heme.anemia.1.txt <<'END'
    14: 3 The whole new text of line 14 ~W:Source_entry
    27: DELETE
    28- first words of a line to delete, which must match
    31~ old words => new words
    40+ a line to put in after line 40
    52$  | Words to add at the end of line 52
    END

Numbers are those that review.py prints. They all refer to the file as it was before this call, so corrections do not shift each other;
after a call they do. "old words" must stand in that line exactly once. Old and new lines are kept in .cache/fixes.log."""
import os, re, subprocess, sys

if len(sys.argv) != 2:
    sys.exit(__doc__)
path, root = sys.argv[1], os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
with open(path, encoding='utf8') as f:
    lines = f.read().split('\n')
new, after = {}, {}
for raw in sys.stdin.read().split('\n'):
    if not raw.strip():
        continue
    m = re.match(r'^\s*(\d+)([:~+$-]) ?(.*)$', raw)
    if not m or not 1 <= int(m[1]) <= len(lines):
        sys.exit(f'cannot read "{raw[:80]}", nothing changed')
    n, how, text = int(m[1]), m[2], m[3].rstrip()
    now = new.get(n, lines[n - 1])
    if how == ':':
        new[n] = text
    elif how == '$':
        new[n] = now + (text if text.startswith(' ') else ' ' + text)
    elif how == '-':
        if not text or not lines[n - 1].startswith(text):
            sys.exit(f'line {n} does not start with "{text[:60]}" but with "{lines[n - 1][:60]}"; nothing changed')
        new[n] = 'DELETE'
    elif how == '+':
        after.setdefault(n, []).append(text)
    else:
        old, arrow, to = text.partition(' => ')
        if not arrow and text.endswith(' =>'):
            old, arrow = text[:-3], '=>'
        if not arrow or now.count(old) != 1:
            sys.exit(f'line {n}: "{old[:60]}" stands there {now.count(old)} times, need once; nothing changed')
        new[n] = now.replace(old, to)
log = []
for n in sorted({*new, *after}, reverse=True):
    put = ([] if new.get(n) == 'DELETE' else [new.get(n, lines[n - 1])]) + after.get(n, [])
    log.append(f'{path}:{n}\n- {lines[n - 1]}\n' + ''.join(f'+ {x}\n' for x in put))
    lines[n - 1:n] = put
with open(path, 'w', encoding='utf8') as f:
    f.write('\n'.join(lines))
os.makedirs(f'{root}/.cache', exist_ok=True)
with open(f'{root}/.cache/fixes.log', 'a', encoding='utf8') as f:
    f.write('\n'.join(reversed(log)) + '\n')
print(f'{len(log)} places corrected')
sys.exit(subprocess.run([sys.executable, f'{root}/tools/bank/check.py', path]).returncode)
