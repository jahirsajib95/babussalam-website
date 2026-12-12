"""fuzala/csv-এর পাঁচটি CSV ফায়ারবেসে পাঁচটি আলাদা কালেকশনে ইমপোর্ট করে।

চালান:
  python scripts/fuzala_import.py --key path/to/service-account.json --dry-run
  python scripts/fuzala_import.py --key path/to/service-account.json

  --key না দিলে GOOGLE_APPLICATION_CREDENTIALS এন্সভায়ারমেন্ট ভেরিয়েবল দেখবে।
  --only fuzala,sathi   শুধু নির্দিষ্ট কালেকশন।
  --dry-run             কিছু লিখবে না, শুধু হিসাব দেখাবে।

নিয়ম:
  * একই ফাইলের ভেতরের ডুপ্লিকেট (নামের কী + ফোন) বাদ যায়।
  * আগে থেকে থাকা ডকুমেন্ট বাদ যায় — একই ফাইল আবার চালালে নতুন ডুপ্লিকেট হয় না।
  * ডকুমেন্ট আইডি স্থির (নাম+ফোন থেকে হ্যাশ), তাই ID বদলায় না।
"""

import argparse
import csv
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSVDIR = os.path.join(ROOT, 'fuzala', 'csv')

# CSV ফাইল → ফায়ারবেস কালেকশন
TYPES = {
    'fuzala': 'fuzala',
    'sathi': 'sathi',
    'kholafa': 'kholafa',
    'madrasa': 'madrasa',
    'kafela': 'kafela',
}

# CSV কলাম → ফায়ারবেস ফিল্ড
COLS = {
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

BATCH = 400
FS = None  # firebase_admin.firestore মডিউল (connect-এ সেট হয়)


def bn_key(s):
    """বানান-ভেদ মিটিয়ে তুলনার কী বানায় (fuzala_build.py-এর মতো)।"""
    s = (s or '').replace('\u200c', '').replace('\u200d', '')
    for a, b in (('ি', 'ী'), ('ু', 'ূ'), ('ে', 'ে'), ('়', ''), ('•', ''),
                 ('\u09df', '\u09af'), ('\u09dc', '\u09a1'), ('\u09dd', '\u09a2'),
                 ('ণ', 'ন'), ('ো', 'ূ'), ('ঁ', '')):
        s = s.replace(a, b)
    return re.sub(r'\s+', '', s)


def phones_of(text):
    out = []
    for tok in re.split(r'[,;/\s]+', text or ''):
        d = re.sub(r'\D', '', tok)
        if len(d) == 10:
            d = '0' + d
        if len(d) == 11 and d.startswith('01') and d not in out:
            out.append(d)
    return out


def doc_id(rec):
    key = '|'.join([rec['nameKey'], rec['phone'] or rec['village'] or rec['thana']])
    return hashlib.sha1(key.encode('utf-8')).hexdigest()[:20]


def read_csv(path):
    """CSV পড়ে, ডুপ্লিকেট বাদ দিয়ে রেকর্ডের তালিকা দেয়।"""
    rows, seen, dup, dropped = [], set(), 0, 0
    with open(path, encoding='utf-8-sig', newline='') as f:
        for raw in csv.DictReader(f):
            rec = {v: (raw.get(k) or '').strip() for k, v in COLS.items()}
            if len(rec['name']) < 3:
                dropped += 1
                continue
            phones = phones_of(rec['phone'])
            rec['phone'] = phones[0] if phones else ''
            rec['phones'] = phones
            rec['nameKey'] = bn_key(rec['name'])
            rec['thanaKey'] = bn_key(rec['thana'])
            key = (rec['nameKey'], rec['phone'] or rec['village'] or rec['thana'])
            if key in seen:
                dup += 1
                continue
            seen.add(key)
            rows.append(rec)
    return rows, dup, dropped


def connect(key_path, project):
    try:
        import firebase_admin
        from firebase_admin import credentials, firestore
    except ImportError:
        sys.exit('আগে ইনস্টল করুন:  pip install firebase-admin')

    global FS
    FS = firestore
    if firebase_admin._apps:
        app = firebase_admin.get_app()
    else:
        if key_path:
            cred = credentials.Certificate(key_path)
        else:
            cred = credentials.ApplicationDefault()
        app = firebase_admin.initialize_app(
            cred, {'projectId': project} if project else None)
    return firestore.client(app=app)


def main():
    ap = argparse.ArgumentParser(description='CSV → Firestore ইমপোর্ট')
    ap.add_argument('--key', help='Firebase service account JSON ফাইলের পাথ')
    ap.add_argument('--project', help='Firebase project id (না দিলে key ফাইল থেকে নেবে)')
    ap.add_argument('--only', help='কমা দিয়ে কালেকশন, যেমন: fuzala,sathi')
    ap.add_argument('--dry-run', action='store_true', help='কিছু লিখবে না')
    args = ap.parse_args()

    only = {x.strip() for x in (args.only or '').split(',') if x.strip()}
    names = [t for t in TYPES if not only or t in only]
    if not names:
        sys.exit('কোনো কালেকশন বাছা হয়নি')

    client = None if args.dry_run else connect(args.key, args.project)

    grand = {'rows': 0, 'dup': 0, 'skip': 0, 'write': 0}
    for t in names:
        path = os.path.join(CSVDIR, t + '.csv')
        if not os.path.isfile(path):
            print(f'  ⚠️  {t}: ফাইল নেই — {os.path.relpath(path, ROOT)}')
            continue
        rows, dup, dropped = read_csv(path)
        coll = TYPES[t]
        print(f'{coll}: CSV {len(rows) + dup} | ফাইলের ভেতরের ডুপ {dup} | '
              f'অসম্পূর্ণ বাদ {dropped} | ইমপোর্টের যোগ্য {len(rows)}')
        grand['rows'] += len(rows)
        grand['dup'] += dup

        if args.dry_run:
            for r in rows[:2]:
                print('   নমুনা:', {k: r[k] for k in ('name', 'phone', 'district', 'thana')},
                      '| id', doc_id(r))
            grand['write'] += len(rows)
            continue

        col = client.collection(coll)
        batch, pending, skipped, wrote = client.batch(), 0, 0, 0
        for r in rows:
            ref = col.document(doc_id(r))
            if ref.get().exists:
                skipped += 1
                continue
            data = {k: r[k] for k in ('name', 'father', 'phone', 'session',
                                      'grade', 'district', 'thana', 'union', 'village')}
            data['phones'] = r['phones']
            data['searchName'] = r['nameKey']
            data['searchThana'] = r['thanaKey']
            data['createdAt'] = FS.SERVER_TIMESTAMP
            batch.set(ref, data)
            pending += 1
            wrote += 1
            if pending >= BATCH:
                batch.commit()
                batch, pending = client.batch(), 0
        if pending:
            batch.commit()
        print(f'   লেখা {wrote} | আগে থেকে ছিল {skipped}')
        grand['skip'] += skipped
        grand['write'] += wrote

    print(f"\nমোট: যোগ্য {grand['rows']} | ফাইলের ভেতরের ডুপ বাদ {grand['dup']} | "
          f"নতুন লেখা {grand['write']} | আগে থেকে ছিল {grand['skip']}")
    if args.dry_run:
        print('এটি ড্রাই-রান — কিছুই লেখা হয়নি।')


if __name__ == '__main__':
    main()
