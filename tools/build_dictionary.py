#!/usr/bin/env python3
"""Builds js/data/words.js from the Hspell 1.4 morphology files (AGPL-3.0).

Usage:  python3 build_dictionary.py <hspell-1.4 dir after `make`> <out words.js>

Output: one line per word family (lemma); each token is <flags><word>,
flags being one base-32 digit:
1 noun, 2 adjective, 4 past, 8 present, 16 future.
Gerunds and infinitives are kept in separate blocks (flags added by the loader).
"""
import base64, gzip, re, sys, os

SRC, OUT = sys.argv[1], sys.argv[2]
NOUN, ADJ, PAST, PRESENT, FUTURE = 1, 2, 4, 8, 16
HEB = re.compile(r"^[א-ת]['א-ת]*$")


def families(name):
    fam = []
    for line in open(os.path.join(SRC, name + '.hif'), encoding='iso-8859-8'):
        line = line.rstrip('\n')
        if line.startswith('#'):
            continue
        if line.startswith('-----'):
            if fam:
                yield fam
            fam = []
            continue
        parts = line.split()
        if len(parts) == 2:
            fam.append((parts[0], parts[1].split(',')))
    if fam:
        yield fam


def classify(tags):
    if 'סמיכות' in tags or 'פרטי' in tags or any(t.startswith(('של/', 'כינוי/')) for t in tags):
        return 0
    if 'ע' in tags:
        return NOUN
    if tags[0] == 'ת':
        return ADJ
    if tags[0] == 'פ' and len(tags) > 1:
        return {'עבר': PAST, 'הווה': PRESENT, 'עתיד': FUTURE}.get(tags[1], 0)
    return 0


blocks = {'main': [], 'gerund': [], 'infinitive': []}
for name in ['nouns', 'verbs', 'shemp', 'extrawords', 'biza-nouns', 'biza-verbs']:
    for fam in families(name):
        words, infs = {}, []
        for word, tags in fam:
            if word[0] in 'LB':           # L = infinitive that takes lamed, B = other prefixes
                if word[0] == 'L' and len(tags) == 2 and tags[1] == 'מקור' and HEB.match(word[1:]):
                    infs.append('ל' + word[1:])
                continue
            flag = classify(tags)
            if flag and HEB.match(word) and len(word) > 1:
                words[word] = words.get(word, 0) | flag
        if infs:
            blocks['infinitive'].append(' '.join(sorted(set(infs))))
        if not words:
            continue
        # extrawords has no family separators: every word is its own family
        groups = [{w: f} for w, f in words.items()] if name == 'extrawords' else [words]
        for g in groups:
            key = 'gerund' if name == 'shemp' else 'main'
            blocks[key].append(' '.join('0123456789abcdefghijklmnopqrstuv'[f] + w for w, f in g.items()))

text = '\n#\n'.join('\n'.join(blocks[k]) for k in ('main', 'gerund', 'infinitive'))
packed = base64.b64encode(gzip.compress(text.encode('utf-8'), 9, mtime=0)).decode('ascii')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('// Hebrew morphological dictionary, generated from Hspell 1.4 by tools/build_dictionary.py.\n')
    f.write('// Copyright (C) 2000-2017 Nadav Har\'El, Dan Kenigsberg. License: AGPL-3.0 (see LICENSE.txt).\n')
    f.write('window.WB = window.WB || {};\nWB.DICT_GZ = "' + packed + '";\n')
print({k: len(v) for k, v in blocks.items()}, len(text.encode()), len(packed))
