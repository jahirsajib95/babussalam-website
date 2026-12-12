"""ফুজালা ফোল্ডারের .docx ফাইল থেকে নাম-ঠিকানা-ফোন-সন বের করে JSON ও CSV বানায়।

চালান:  python scripts/fuzala_extract.py
আউটপুট: fuzala/fuzala-raw.json, fuzala/fuzala-review.csv
"""
import csv
import io
import json
import os
import re
import sys

import docx
import bijoy_unicode as bu

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = None
for d in os.listdir(ROOT):
    if d.startswith('ফুজালা') or d.startswith('ফুযালা'):
        SRC = os.path.join(ROOT, d)
if SRC is None:
    sys.exit('ফুজালা ফোল্ডার পাওয়া যায়নি')
OUT = os.path.join(ROOT, 'fuzala')
os.makedirs(OUT, exist_ok=True)

BN = str.maketrans('০১২৩৪৫৬৭৮৯', '0123456789')
PHONE_TOKEN = re.compile(r'[\d০-৯][\d০-৯\-–/]{8,16}')
SESSION_RE = re.compile(r'((?:1[34]\d{2}|20\d{2})\s*[-–/]\s*\d{2,4})')
HEADER_WORDS = ('মোবাইল', 'নাম্বার', 'নাম্বার', 'নাম', 'ঠিকানা', 'ক্র.', 'ক্রম', 'সন',
                'স্বাক্ষর', 'সংশোধনী', 'ফারাগাত', 'জেলা', 'বিভাগ')
GRADE_WORDS = ('দাওরা', 'ইফতা', 'হিফজ', 'ফাযিল', 'কামিল', 'তাকমিল', 'মিযান', 'নাহবেমীর')


def has_bn(s):
    return any('\u0980' <= c <= '\u09FF' for c in s)


def conv(s):
    s = re.sub(r'\s+', ' ', s.replace('\n', ' ')).strip()
    if not s:
        return ''
    return s if has_bn(s) else bu.to_unicode(s)


def digits(s):
    return s.translate(BN)


def uniq_cells(row):
    out = []
    for c in row.cells:
        v = conv(c.text)
        if v and (not out or out[-1] != v):
            out.append(v)
    return out


def find_phones(text):
    out = []
    for tok in re.split(r'[\s,;|#]+', text):
        v = re.sub(r'\D', '', digits(tok))
        if not v.startswith('0') or not (10 <= len(v) <= 12):
            continue
        if len(v) == 10:
            v = '0' + v
        v = v[:11]
        if v not in out:
            out.append(v)
    return out


def clean_name(s):
    s = re.sub(r'^[০-৯\d.\s]*', '', s)
    s = re.split(r'পিতা|পিতাঃ', s)[0]
    return s.strip(' :،|.')


def is_header(text):
    t = re.sub(r'[\s.০-৯\d]', '', text)
    if len(t) <= 2:
        return True
    return any(w in t for w in ('মোবাইল', 'নাম্বার', 'স্বাক্ষর', 'সংশোধনী', 'ফারাগাত', 'ক্রম', 'নং')) or t == 'নাম'


def section_name(text):
    t = text.strip()
    if len(t) > 70:
        t = t[-70:]
    m = re.findall(r'([^।,]{2,40}?(?:থানা|মাদরাসা|মাদ্রাসা))', t)
    if m:
        return m[-1].strip(' .।')
    return t[:40]


def parse_row(cells, meta):
    joined = ' | '.join(cells)
    if len(re.sub(r'\s', '', joined)) < 12:
        return None
    phones = find_phones(joined)
    session = grade = ''
    for c in cells:
        m = SESSION_RE.search(digits(c))
        if m and not session:
            session = re.sub(r'\s', '', m.group(1))
        for g in GRADE_WORDS:
            if g in c and not grade:
                grade = g
    name = father = address = ''
    for c in cells:
        flat = c.replace('পিতাঃ', 'পিতা:').replace('পিতা :', 'পিতা:')
        if 'পিতা' in flat and not name:
            head, _, tail = flat.partition('পিতা')
            name = clean_name(head)
            father = tail.lstrip(' :').strip()
            break
    if not name:
        cand = [c for c in cells
                if not find_phones(c) and not SESSION_RE.search(digits(c)) and not is_header(c)]
        cand = [c for c in cand if len(c) > 5]
        if cand:
            name = clean_name(max(cand, key=len))
    if not name or is_header(name):
        return None
    for c in cells:
        if c == address or c in (name, father) or not c:
            continue
        if name and name[:12] in c:
            continue
        if find_phones(c) and len(re.sub(r'[\d\s\-–]', '', c)) < 6:
            continue
        if 'গ্রাম' in c or 'পোঃ' in c or 'ডাকঘর' in c or 'পোস্ট' in c:
            address = c
            break
    if not address:
        cand = [c for c in cells if c not in (name, father) and not find_phones(c)
                and c.count(',') + c.count('.') >= 1 and len(c) > 8 and name[:12] not in c]
        if cand:
            address = max(cand, key=len)
    return {
        'name': name,
        'father': father,
        'address': address,
        'phones': phones,
        'session': session,
        'grade': grade,
        'type': meta['type'],
        'division': meta['division'],
        'district': meta['district'],
        'thana': meta['thana'],
        'source': meta['source'],
    }


def file_meta(fname):
    stem = os.path.splitext(fname)[0]
    division = district = ''
    if 'বিভাগ' in stem:
        division = stem.replace('বিভাগ', '').strip()
    elif stem.startswith('জেলা'):
        district = stem.replace('জেলা', '').strip()
    else:
        district = stem
    t = 'fuzala'
    if 'খোলাফা' in stem:
        t = 'kholafa'
    elif 'কাফেলা' in stem:
        t = 'kafela'
    elif 'মাদরাসা' in stem:
        t = 'madrasa'
    elif 'সাথী' in stem:
        t = 'sathi'
    return {'division': division, 'district': district, 'type': t, 'source': fname, 'thana': ''}


def main():
    rows, stats = [], []
    files = [f for f in sorted(os.listdir(SRC)) if f.lower().endswith('.docx')]
    for fname in files:
        meta = file_meta(fname)
        doc = docx.Document(os.path.join(SRC, fname))
        before = len(rows)
        for t in doc.tables:
            for row in t.rows:
                cells = uniq_cells(row)
                if not cells:
                    continue
                if len(cells) == 1:
                    h = cells[0]
                    if ('থানা' in h or 'মাদরাসা' in h or 'মাদ্রাসা' in h) and not find_phones(h):
                        meta['thana'] = section_name(h)
                    continue
                item = parse_row(cells, meta)
                if item:
                    rows.append(item)
        stats.append((fname, len(rows) - before))

    seen, uniq, dup = set(), [], 0
    for r in rows:
        key = (re.sub(r'\s', '', r['name']), r['phones'][0] if r['phones'] else '')
        if key[1] and key in seen:
            dup += 1
            continue
        seen.add(key)
        uniq.append(r)

    with open(os.path.join(OUT, 'fuzala-raw.json'), 'w', encoding='utf-8') as f:
        json.dump(uniq, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, 'fuzala-review.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f)
        w.writerow(['ধরন', 'বিভাগ', 'জেলা', 'থানা', 'নাম', 'পিতা', 'ঠিকানা', 'ফোন', 'সন', 'স্তর', 'ফাইল'])
        for r in uniq:
            w.writerow([r['type'], r['division'], r['district'], r['thana'], r['name'],
                        r['father'], r['address'], ', '.join(r['phones']), r['session'],
                        r['grade'], r['source']])

    print('ফাইল অনুযায়ী:')
    for n, c in stats:
        print(f'  {c:5}  {n}')
    print(f'\nমোট পাওয়া গেছে: {len(rows)}')
    print(f'ডুপ্লিকেট বাদ: {dup}')
    print(f'ফোন আছে: {sum(1 for r in uniq if r["phones"])}')
    print(f'সন আছে: {sum(1 for r in uniq if r["session"])}')
    print(f'ঠিকানা আছে: {sum(1 for r in uniq if r["address"])}')
    print('আউটপুট: fuzala/fuzala-raw.json, fuzala/fuzala-review.csv')


if __name__ == '__main__':
    main()
