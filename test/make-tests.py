"""Writes extra tests for every problem to core/extra-tests.json, using the solutions in test/solutions.json.
Run it again after adding a problem: python3 test/make-tests.py. The same tests come out every time."""
import json, os, random
here = os.path.dirname(os.path.abspath(__file__))
R = random.Random(2026)
sol = json.load(open(os.path.join(here, 'solutions.json')))
ints = lambda n, lo=-50, hi=50: [R.randint(lo, hi) for _ in range(n)]
word = lambda n, letters='abcdefghij': ''.join(R.choice(letters) for _ in range(n))
sizes = [2, 3, 5, 8, 13, 30, 80, 200]
grid = lambda r, c, lo=0, hi=1: [ints(c, lo, hi) for _ in range(r)]

def two_sum(n):
    while True:
        a = R.sample(range(-500, 500), n); i, j = R.sample(range(n), 2); target = a[i] + a[j]
        if sum(a[x] + a[y] == target for x in range(n) for y in range(x)) == 1: return [a, target]
def second(n):
    a = ints(n); return [a if len(set(a)) > 1 else a + [a[0] + 1]]
def missing(n):
    a = list(range(n + 1)); a.pop(R.randrange(n + 1)); R.shuffle(a); return [a]
def anagram(n):
    a = list(word(n)); b = a[:]; R.shuffle(b)
    if R.random() < 0.5: b[0] = 'z'
    return [''.join(a), ''.join(b)]
def palindrome(n):
    half = word(n, 'aB1c'); s = half + half[::-1].swapcase()
    return [s if R.random() < 0.6 else s + 'x!']
def brackets(n):
    s, stack = '', []
    while len(s) < n:
        if stack and R.random() < 0.5: s += stack.pop()
        else: o, c = R.choice(['()', '[]', '{}']); s += o; stack.append(c)
    s += ''.join(reversed(stack)); return [s if R.random() < 0.6 else s[:-1] + R.choice('([{')]
def prefix(n):
    p = word(R.randint(0, 6)); return [[p + word(R.randint(0, 5)) for _ in range(min(n, 12))]]
def roman(n):
    x, s = R.randint(1, 3999), ''
    for v, r in [(1000, 'M'), (900, 'CM'), (500, 'D'), (400, 'CD'), (100, 'C'), (90, 'XC'), (50, 'L'), (40, 'XL'), (10, 'X'), (9, 'IX'), (5, 'V'), (4, 'IV'), (1, 'I')]:
        s += r * (x // v); x %= v
    return [s]
def intervals(n):
    out = []
    for _ in range(min(n, 60)): a = R.randint(0, 200); out.append([a, a + R.randint(0, 9)])
    return [out]
def majority(n):
    m = R.randint(1, 9); a = [m] * (n // 2 + 1) + ints(n - n // 2 - 1, 10, 20); R.shuffle(a); return [a]
def square(n):
    k = min(n, 9); return [grid(k, k, 0, 99)]

make = {
    'reverse': lambda n: [word(n, 'abc XYZ')], 'vowels': lambda n: [word(n, 'aeiouAEIOUbcdXYZ ')], 'fizzbuzz': lambda n: [n * 2],
    'two-sum': two_sum, 'missing': missing, 'palindrome': palindrome, 'second': second, 'anagram': anagram,
    'prime': lambda n: [R.choice([R.randint(2, 100), R.choice([7919, 7921, 104729, 10403, 9973, 561])])], 'prefix': prefix,
    'rotate': lambda n: [ints(n), R.randint(0, n * 3)], 'roman': roman, 'product': lambda n: [ints(min(n, 9), -5, 6)], 'brackets': brackets,
    'max-subarray': lambda n: [ints(n)], 'unique-substring': lambda n: [word(n, 'abcdefghijklmnop')], 'stairs': lambda n: [R.randint(4, 45)],
    'merge': intervals, 'coins': lambda n: [sorted(R.sample(range(2, 30), 3)), R.randint(1, 300)], 'edit': lambda n: [word(min(n, 25), 'abc'), word(min(n + 1, 24), 'abc')],
    'digit-sum': lambda n: [R.randint(0, 10 ** min(n, 14))], 'no-repeats': lambda n: [ints(n, 0, 20)],
    'word-count': lambda n: [''.join(word(R.randint(1, 5)) + ' ' * R.randint(1, 3) for _ in range(min(n, 30)))], 'longest-word': lambda n: [[word(R.randint(1, 9)) for _ in range(min(n, 40))]],
    'move-zeros': lambda n: [[R.choice([0, 0, R.randint(-9, 9)]) for _ in range(n)]], 'factorial': lambda n: [R.randint(2, 18)],
    'title-case': lambda n: [' '.join(word(R.randint(1, 7), 'abcdXYz') for _ in range(min(n, 20)))], 'running-total': lambda n: [ints(n)],
    'majority': majority, 'compress': lambda n: [word(n, 'ab')], 'kth-largest': lambda n: [ints(n), R.randint(1, n)],
    'spiral': lambda n: [grid(R.randint(1, 7), R.randint(1, 7), 0, 99)], 'turn-grid': square, 'best-trade': lambda n: [ints(n, 1, 200)],
    'no-neighbours': lambda n: [ints(n, 0, 60)], 'jump': lambda n: [[R.choice([0, 1, 1, 2, 3]) for _ in range(min(n, 30))]], 'increasing': lambda n: [ints(n, 0, 300)],
    'islands': lambda n: [grid(min(n, 14), min(n + 1, 15))], 'rain': lambda n: [ints(n, 0, 12)], 'common': lambda n: [word(min(n, 40), 'abcd'), word(min(n + 2, 40), 'abcd')],
}
assert set(make) == set(sol), set(make) ^ set(sol)
out = {}
for pid, code in sol.items():
    ns = {}; exec(code, ns); seen, tests = set(), []
    for n in sizes:
        for _ in range(20):
            args = make[pid](n); key = json.dumps(args)
            if key not in seen: break
        if key in seen: continue
        seen.add(key); tests.append({'args': args, 'expected': ns['solution'](*json.loads(key))})
    out[pid] = tests
json.dump(out, open(os.path.join(here, '..', 'core', 'extra-tests.json'), 'w'), separators=(',', ':'))
print(len(out), 'problems,', sum(map(len, out.values())), 'extra tests')
for pid in ('palindrome', 'anagram', 'prime', 'brackets', 'jump'): print(pid, [t['expected'] for t in out[pid]])
