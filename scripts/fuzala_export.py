"""ফুজালা তথ্যভান্ডারের পাবলিক ফাইল তৈরি করে: fuzala/data/<কালেকশন>.json

কেন: পাবলিক পেজগুলো Firestore থেকে পুরো তালিকা পড়ে (হাজারো ডকুমেন্ট),
তাতে ফায়ারবেসের দৈনিক পড়ার কোটা দ্রুত শেষ হয়ে যায়। তাই পাবলিক পেজ
সাইটের নিজের JSON ফাইল পড়ে — কোনো কোটা লাগে না, দ্রুতও।

চালান:
  python scripts/fuzala_export.py --key .tmp/service-account.json
      ফায়ারবেসের বর্তমান ডেটা (অ্যাডমিনের সব সংশোধনসহ) থেকে ফাইল বানায়।

  python scripts/fuzala_export.py --from-csv
      ফায়ারবেসে না গিয়ে CSV থেকে বানায় (কোটা শেষ হলে বা ইন্টারনেট ছাড়া)।

এখন আর হাতে চালাতে হয় না: অ্যাডমিন প্যানেলে যোগ/সম্পাদনা/মুছে ফেলার
সঙ্গে সঙ্গে পাবলিক পেজের তালিকা (ফায়ারবেসের fuzala_public ডকুমেন্ট)
নিজে থেকেই নতুন হয়। এই স্ক্রিপ্টটি এখন কেবল ব্যাকআপ বা CSV থেকে
ফাইল বানানোর জন্য।
"""

import argparse
import csv
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSVDIR = os.path.join(ROOT, 'fuzala', 'csv')
OUTDIR = os.path.join(ROOT, 'fuzala', 'data')

COLLS = ['fuzala', 'sathi', 'kholafa', 'madrasa', 'kafela']

# CSV-র কলাম → ফায়ারবেস ফিল্ডের নাম
CSV_COLS = {
    'নাম': 'name',
    'পিতা': 'father',
    'ফোন': 'phone',
    'শিক্ষাবর্ষ': 'session',
    'দাওরা/ইফতা': 'grade',
    'জেলা': 'district',
    'থানা': 'thana',
    'ইউনিয়ন': 'union',
    'গ্রাম': 'village',
}

FIELDS = ['name', 'father', 'phone', 'session', 'grade', 'district', 'thana', 'union', 'village']


def bn_key(s):
    """fuzala_import.py-র মতোই বানান-ভেদ মিটানো কী।"""
    s = (s or '').replace('\u200c', '').replace('\u200d', '')
    for a, b in (('ি', 'ী'), ('ু', 'ূ'), ('়', ''), ('•', ''),
                 ('য়', 'য'), ('ড়', 'ড'), ('ঢ়', 'ঢ'),
                 ('ণ', 'ন'), ('ো', 'ূ'), ('ঁ', '')):
        s = s.replace(a, b)
    return re.sub(r'\s+', '', s)


def from_csv(coll):
    path = os.path.join(CSVDIR, coll + '.csv')
    rows, seen = [], set()
    with open(path, encoding='utf-8-sig', newline='') as f:
        for rec in csv.DictReader(f):
            row = {k: (rec.get(col) or '').strip() for col, k in CSV_COLS.items()}
            key = (bn_key(row['name']), row['phone'] or row['village'] or row['thana'])
            if not row['name'] or key in seen:
                continue
            seen.add(key)
            rows.append(row)
    return rows


def from_firestore(key_file, coll):
    import firebase_admin
    from firebase_admin import credentials, firestore

    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(key_file))

    rows = []
    for doc in firestore.client().collection(coll).stream():
        d = doc.to_dict() or {}
        row = {k: d.get(k) or '' for k in FIELDS}
        if not row['name']:
            continue
        rows.append(row)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--key', help='service account JSON (Firestore থেকে পড়ার জন্য)')
    ap.add_argument('--from-csv', action='store_true', help='Firestore বাদ দিয়ে CSV থেকে বানাও')
    ap.add_argument('--only', help='শুধু এই কালেকশনগুলো, কমা দিয়ে')
    args = ap.parse_args()

    if not args.from_csv and not args.key:
        ap.error('--key দিন, অথবা --from-csv দিন')

    colls = [c.strip() for c in args.only.split(',')] if args.only else COLLS
    os.makedirs(OUTDIR, exist_ok=True)

    total = 0
    for coll in colls:
        if args.from_csv:
            rows = from_csv(coll)
            src = 'CSV'
        else:
            rows = from_firestore(args.key, coll)
            src = 'Firestore'
        rows.sort(key=lambda r: r['name'])
        out = os.path.join(OUTDIR, coll + '.json')
        with open(out, 'w', encoding='utf-8') as f:
            json.dump(rows, f, ensure_ascii=False, separators=(',', ':'))
        total += len(rows)
        print(f'{coll:9s} {len(rows):5d} সারি ({src}) → {os.path.relpath(out, ROOT)}')

    print(f'মোট {total} সারি')


if __name__ == '__main__':
    sys.exit(main())
