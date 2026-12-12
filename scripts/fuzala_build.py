"""ফুজালা ফোল্ডারের docx ও pdf পড়ে ৫ ধরনের আলাদা CSV বানায়।

চালান:  PYTHONIOENCODING=utf-8 python scripts/fuzala_build.py
আউটপুট: fuzala/csv/{fuzala,sathi,kholafa,madrasa,kafela}.csv
         fuzala/fuzala-all.json
"""
import collections
import csv
import io
import json
import os
import re
import sys

import bijoy_unicode as bu
import docx
import pymupdf

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'fuzala')
CSVDIR = os.path.join(OUT, 'csv')
os.makedirs(CSVDIR, exist_ok=True)

BN = str.maketrans('০১২৩৪৫৬৭৮৯', '0123456789')
BT = '\u0980-\u09ff'
DISTRICTS = {
    'ঢাকা': 'ঢাকা', 'গাজীপুর': 'ঢাকা', 'কিশোরগঞ্জ': 'ঢাকা', 'মানিকগঞ্জ': 'ঢাকা',
    'মুন্সিগঞ্জ': 'ঢাকা', 'নারায়ণগঞ্জ': 'ঢাকা', 'নরসিংদী': 'ঢাকা', 'টাঙ্গাইল': 'ঢাকা',
    'ফরিদপুর': 'ঢাকা', 'গোপালগঞ্জ': 'ঢাকা', 'মাদারীপুর': 'ঢাকা', 'রাজবাড়ী': 'ঢাকা',
    'শরীয়তপুর': 'ঢাকা',
    'চট্টগ্রাম': 'চট্টগ্রাম', 'কক্সবাজার': 'চট্টগ্রাম', 'কুমিল্লা': 'চট্টগ্রাম',
    'ব্রাহ্মণবাড়িয়া': 'চট্টগ্রাম', 'চাঁদপুর': 'চট্টগ্রাম', 'ফেনী': 'চট্টগ্রাম',
    'নোয়াখালী': 'চট্টগ্রাম', 'লক্ষ্মীপুর': 'চট্টগ্রাম', 'খাগড়াছড়ি': 'চট্টগ্রাম',
    'রাঙ্গামাটি': 'চট্টগ্রাম', 'বান্দরবান': 'চট্টগ্রাম',
    'রাজশাহী': 'রাজশাহী', 'বগুড়া': 'রাজশাহী', 'জয়পুরহাট': 'রাজশাহী',
    'নওগাঁ': 'রাজশাহী', 'নাটোর': 'রাজশাহী', 'চাঁপাইনবাবগঞ্জ': 'রাজশাহী',
    'পাবনা': 'রাজশাহী', 'সিরাজগঞ্জ': 'রাজশাহী',
    'খুলনা': 'খুলনা', 'বাগেরহাট': 'খুলনা', 'চুয়াডাঙ্গা': 'খুলনা', 'যশোর': 'খুলনা',
    'ঝিনাইদহ': 'খুলনা', 'কুষ্টিয়া': 'খুলনা', 'মাগুরা': 'খুলনা', 'মেহেরপুর': 'খুলনা',
    'নড়াইল': 'খুলনা', 'সাতক্ষীরা': 'খুলনা',
    'বরিশাল': 'বরিশাল', 'বরগুনা': 'বরিশাল', 'ভোলা': 'বরিশাল', 'ঝালকাঠি': 'বরিশাল',
    'পটুয়াখালী': 'বরিশাল', 'পিরোজপুর': 'বরিশাল',
    'সিলেট': 'সিলেট', 'হবিগঞ্জ': 'সিলেট', 'মৌলভীবাজার': 'সিলেট', 'সুনামগঞ্জ': 'সিলেট',
    'রংপুর': 'রংপুর', 'দিনাজপুর': 'রংপুর', 'গাইবান্ধা': 'রংপুর', 'কুড়িগ্রাম': 'রংপুর',
    'লালমনিরহাট': 'রংপুর', 'নীলফামারী': 'রংপুর', 'পঞ্চগড়': 'রংপুর', 'ঠাকুরগাঁও': 'রংপুর',
    'ময়মনসিংহ': 'ময়মনসিংহ', 'জামালপুর': 'ময়মনসিংহ', 'নেত্রকোনা': 'ময়মনসিংহ',
    'শেরপুর': 'ময়মনসিংহ',
}
ALIAS = {
    'মোমেনশাহী': 'ময়মনসিংহ', 'ময়মনসিং': 'ময়মনসিংহ', 'ময়মনসিং': 'ময়মনসিংহ',
    'বি-বাড়িয়া': 'ব্রাহ্মণবাড়িয়া', 'বি.বাড়িয়া': 'ব্রাহ্মণবাড়িয়া',
    'বিবাড়িয়া': 'ব্রাহ্মণবাড়িয়া', 'ব্রাহ্মনবাড়িয়া': 'ব্রাহ্মণবাড়িয়া',
    'নোয়াখালি': 'নোয়াখালী', 'লক্ষীপুর': 'লক্ষ্মীপুর', 'গাজিপুর': 'গাজীপুর',
    'নারায়নগঞ্জ': 'নারায়ণগঞ্জ', 'নারায়নগন্জ': 'নারায়ণগঞ্জ', 'টাঙ্গাঈল': 'টাঙ্গাইল',
    'সিরাজগনঞ্জ': 'সিরাজগঞ্জ', 'জামালপুুর': 'জামালপুর', 'ঝালকাঠী': 'ঝালকাঠি',
    'নওগাঁও': 'নওগাঁ', 'ঠাকুরগাও': 'ঠাকুরগাঁও', 'রাঙামাটি': 'রাঙ্গামাটি',
    'কক্সবাজার': 'কক্সবাজার', 'কুমিল্লা': 'কুমিল্লা', 'কুষ্টিয়া': 'কুষ্টিয়া',
    'কুস্টিয়া': 'কুষ্টিয়া', 'নীলফামারি': 'নীলফামারী', 'পিরুজপুর': 'পিরোজপুর',
    'সোনামগঞ্জ': 'সুনামগঞ্জ', 'নেত্রকোণা': 'নেত্রকোনা',
    'চাপাইনবাবগঞ্জ': 'চাঁপাইনবাবগঞ্জ', 'বি.বাড়ীয়া': 'ব্রাহ্মণবাড়িয়া',
    'কুমিলা': 'কুমিল্লা', 'নারায়গঞ্জ': 'নারায়ণগঞ্জ', 'মুধিগঞ্জ': 'মুন্সিগঞ্জ',
    'মুপ্টীগঞ্জ': 'মুন্সিগঞ্জ', 'মুন্সীগঞ্জ': 'মুন্সিগঞ্জ', 'মোমেনশাহী': 'ময়মনসিংহ',
}
# থানা → জেলা (যেখানে সোর্সে জেলা ভুল/ফাঁকা ছিল)
UPAZILA = {
    'আটপাড়া': 'নেত্রকোনা', 'আশুগঞ্জ': 'ব্রাহ্মণবাড়িয়া', 'কেন্দুয়া': 'নেত্রকোনা',
    'কোতয়ালী সদর': 'কুষ্টিয়া', 'গাছা': 'গাজীপুর', 'গাজীপুর': 'গাজীপুর',
    'চাপাইনবাবগঞ্জ': 'চাঁপাইনবাবগঞ্জ', 'জামালগঞ্জ': 'সুনামগঞ্জ',
    'জিয়া নগর': 'পিরোজপুর', 'জীবন নগর': 'চুয়াডাঙ্গা', 'ধুনট': 'বগুড়া',
    'নরসিংদী': 'নরসিংদী', 'নাসিরনগর': 'ব্রাহ্মণবাড়িয়া', 'বাউফল': 'পটুয়াখালী',
    'বেগমগঞ্জ': 'নোয়াখালী', 'ভুরুঙ্গামারী': 'কুড়িগ্রাম',
    'ময়মনসিংহ সদর': 'ময়মনসিংহ', 'শাহজাহানপুর': 'বগুড়া',
    'হালুয়াঘাট': 'ময়মনসিংহ', 'হোমনা': 'কুমিল্লা', 'মেঘনা': 'কুমিল্লা',
    'চান্দিনা': 'কুমিল্লা', 'গৌরীপুর': 'ময়মনসিংহ', 'ঈশ্বরগঞ্জ': 'ময়মনসিংহ',
    'নান্দাইল': 'ময়মনসিংহ', 'ফুলপুর': 'ময়মনসিংহ', 'তারাকান্দা': 'ময়মনসিংহ',
    'ধোবাউড়া': 'ময়মনসিংহ', 'ফুলবাড়িয়া': 'ময়মনসিংহ', 'ফুলবাড়ীয়া': 'ময়মনসিংহ',
    'নালিতা বাড়ী': 'শেরপুর', 'নালিতাবাড়ী': 'শেরপুর', 'হোসেনপুর': 'কিশোরগঞ্জ',
    'শ্রীনগর': 'মুন্সিগঞ্জ', 'আড়াইহাজার': 'নারায়ণগঞ্জ', 'ভূরুঙ্গামারী': 'কুড়িগ্রাম',
    'কীশুরগঞ্জ': 'কিশোরগঞ্জ', 'পূর্বধলা': 'নেত্রকোনা', 'নন্দীগ্রাম': 'বগুড়া',
}
HEADER_KEYS = {
    'নাম': 'name', 'নাম্বার': 'phone', 'মোবাইল': 'phone', 'ফোন': 'phone',
    'ঠিকানা': 'address', 'পূর্ণ': 'address', 'সন': 'session', 'সাল': 'session',
    'ফারাগাত': 'session', 'উপজেলা': 'upazila', 'মুহতামিম': 'muhtamim',
    'শিক্ষক': 'skip', 'ছাত্র': 'skip', 'ক্রম': 'skip', 'ক্র': 'skip',
    'সংশোধনী': 'skip', 'স্বাক্ষর': 'skip', 'কর্মস্থল': 'skip', 'দাওরা': 'grade',
    'ইফতা': 'grade', 'খেলাফত': 'session',
}
GRADE_WORDS = ('দাওরা', 'ইফতা', 'হিফজ', 'ফাযিল', 'কামিল', 'তাকমিল', 'মিযান',
               'নাহবেমীর', 'জামাত')
SESSION_RE = re.compile(r'((?:1[2-4]\d{2}|20\d{2})\s*[-–/]\s*\d{2,4})')
SPLIT = re.compile(r'\s*[|/]+\s*|\n')
JUNK_NAMES = {'ঠিকানা', 'নাম', 'মোবাইল', 'মোবাইল নাম্বার', 'শিক্ষক সংখ্যা', 'মাদরাসার নাম',
              'খেলাফত সন', 'ক্রম', 'ক্রমিক', 'নং', 'স্বাক্ষর', 'সংশোধনী', 'কর্মস্থল',
              'জেলা', 'থানা', 'বিভাগ', 'পিতা', 'ফোন', 'শিক্ষাবর্ষ', 'দাওরা/ইফতা',
              'ফুযালা সংখ্যা', 'মোট ফুযালা সংখ্যা =', 'স্তর', 'ধরন'}


def has_bn(s):
    return any('\u0980' <= c <= '\u09FF' for c in s)


def conv(s):
    """প্রতি শব্দে বিজয় ↔ ইউনিকোড ঠিক করে।"""
    if not s:
        return ''
    out = []
    for tok in re.split(r'\s+', s.replace('\n', ' ')):
        if not tok:
            continue
        out.append(tok if has_bn(tok) else bu.to_unicode(tok))
    return ' '.join(out).strip()




def norm(s):
    s = re.sub(r'\s+', ' ', (s or '').replace('\n', ' ')).strip()
    return s.strip(' |,।.-')


def bn_key(s):
    """বানান ভিন্নতা মেটায় (ি/ী, ু/ূ ইত্যাদি)।"""
    s = (s or '').replace('\u200c', '').replace('\u200d', '')
    for a, b in (('ি', 'ী'), ('ু', 'ূ'), ('ে', 'ে'), ('়', ''), ('•', ''),
                 ('\u09df', '\u09af'), ('\u09dc', '\u09a1'), ('\u09dd', '\u09a2'),
                 ('ণ', 'ন'), ('ো', 'ূ'), ('ঁ', '')):
        s = s.replace(a, b)
    return s


def canon_district(raw):
    s = re.sub(r'[\s০-৯\d\-–.,।|:()]', '', raw or '')
    if not s:
        return ''
    if s in DISTRICTS:
        return s
    if s in ALIAS:
        return ALIAS[s]
    k = bn_key(s)
    for name in list(DISTRICTS) + list(ALIAS):
        if bn_key(name) == k:
            return ALIAS.get(name, name)
    for name in list(DISTRICTS) + list(ALIAS):
        if len(s) > 3 and (s.startswith(name) or name.startswith(s)):
            return ALIAS.get(name, name)
    return ''


def phones_of(text):
    out = []
    for tok in re.split(r'[\s,;|#/]+', text or ''):
        d = re.sub(r'\D', '', tok.translate(BN))
        if not d.startswith('0') or not (10 <= len(d) <= 12):
            continue
        if len(d) == 10:
            d = '0' + d
        d = d[:11]
        if d not in out:
            out.append(d)
    return out


LABELS = (('village', 'গ্রাম'), ('post', 'পো'), ('union', 'ইউনিয়ন'),
          ('thana', 'থানা'), ('district', 'জেলা'), ('division', 'বিভাগ'))
CLEAN = [
    (re.compile(r'গ্রাম\s*[:\-ঃ।]+\s*'), ' গ্রাম: '),
    (re.compile(r'\bগ্রাম(?=\s*[^:\s])'), ' গ্রাম: '),
    (re.compile(r'পোষ্ট\s*[:\-ঃ।]*\s*|পোঃ|পো:|\bপোস্ট\b|ডাকঘর\s*[:\-ঃ।]*|পোস্ট\s*অফিস\s*[:\-ঃ।]*|\S*স্ট\s*[:ঃ।]\s*'), ' পো: '),
    (re.compile(r'থানা\s*[:\-ঃ।]*\s*'), ' থানা: '),
    (re.compile(r'(?:জেলা|জিলা|জোলা)\s*[:\-ঃ।]*\s*'), ' জেলা: '),
    (re.compile(r'ইউনিয়ন\s*[:\-ঃ।]*|ইউ\s*\.?\s*পি\.?\s*[:\-ঃ।]+'), ' ইউনিয়ন: '),
    (re.compile(r'বিভাগ\s*[:\-ঃ।]+\s*'), ' বিভাগ: '),
]
LABEL_PREFIX = re.compile(
    r'^\s*(?:গ্রাম|পো|পোষ্ট|ইউনিয়ন|থানা|জেলা|জিলা|জোলা|বিভাগ)\s*[:\-ঃ।]*\s*')
ADDR_LABEL_RE = re.compile(r'\s(?:গ্রাম|পো|পোষ্ট|ইউনিয়ন|থানা|জেলা|জিলা|জোলা|বিভাগ)\s*[:ঃ।]')


def split_address(addr, thana_hint='', district_hint=''):
    """ঠিকানা থেকে গ্রাম, ইউনিয়ন, থানা, জেলা বের করে।"""
    res = {k: '' for k, _ in LABELS}
    t = ' ' + norm(addr) + ' '
    for rx, rep in CLEAN:
        t = rx.sub(rep, t)
    for key, label in LABELS:
        m = re.search(label + r':\s*(.*?)(?=\s(?:গ্রাম|পো|ইউনিয়ন|থানা|জেলা|বিভাগ):|\s*$)', t)
        if m:
            res[key] = norm(m.group(1)).strip(', ')
    if not res['district']:
        for part in reversed([p for p in re.split(r'[,।.]', norm(addr)) if p.strip()]):
            d = canon_district(part)
            if d:
                res['district'] = d
                break
    # লেবেল ছাড়া কমা দিয়ে লেখা ঠিকানা: ক্রম ধরা হয় গ্রাম, পোস্ট, থানা[, জেলা]
    if not res['thana']:
        parts = [norm(LABEL_PREFIX.sub('', p)) for p in re.split(r'[,।.]', t) if norm(p)]
        parts = [p for p in parts if p and not re.fullmatch(r'[০-৯\d\s\-/এ]+', p)]
        if parts and canon_district(parts[-1]):
            if not res['district']:
                res['district'] = canon_district(parts[-1])
            parts = parts[:-1]
        if len(parts) >= 3:
            if not res['village']:
                res['village'] = parts[0]
            if not res['union']:
                res['union'] = parts[1]
            res['thana'] = parts[2]
        elif parts and not res['village']:
            res['village'] = parts[0]
    if not res['district']:
        res['district'] = canon_district(district_hint)
    if not res['thana'] and thana_hint:
        res['thana'] = norm(thana_hint)
    res['thana'] = re.sub(r'^(?:থানা\s*[:ঃ]?\s*)', '', res['thana'])
    res['thana'] = re.sub(r'\s*থানা$', '', res['thana']).strip(', ')
    if re.fullmatch(r'[\s০-৯\d\-/]+', res['thana'] or ''):
        res['thana'] = ''
    res['district'] = canon_district(res['district']) if res['district'] else ''
    # থানা/গ্রামের ভেতরে ঢুকে যাওয়া জেলা বের করে
    def peel(v):
        keep = []
        for p in re.split(r'[,]', v or ''):
            p = norm(p)
            if not p:
                continue
            d = canon_district(p) if len(p) <= 30 else ''
            if d:
                if not res['district']:
                    res['district'] = d
                continue
            keep.append(p)
        return keep or [norm(v)]

    th = peel(res['thana'])
    res['thana'] = th[0] if th else ''
    for name in DISTRICTS:
        if res['thana'].endswith(' ' + name) and len(res['thana']) > len(name):
            res['thana'] = res['thana'][:-len(name)].strip()
            if not res['district']:
                res['district'] = name
            break
    vl = peel(res['village'])
    res['village'] = vl[0] if vl else ''
    res['village'] = norm(LABEL_PREFIX.sub('', res['village']))
    res['division'] = DISTRICTS.get(res['district'], '')
    return res


# ---------------- docx ----------------

def uniq_cells(row):
    """মার্জ হওয়া একই সেল বাদ দেয়, কিন্তু খালি সেল রাখে (কলাম নড়ে যাবে না)।"""
    out, seen = [], []
    for c in row.cells:
        tc = c._tc
        if any(tc is s for s in seen):
            continue
        seen.append(tc)
        out.append(norm(conv(c.text)))
    return out


def cell_role(c):
    low = re.sub(r'[^\u0980-\u09ff ]', '', c)
    if low == 'নাম' or low == 'মাদরাসার নাম' or ('নাম' in low and 'নাম্বার' not in low):
        return 'name'
    if 'উপজেলা' in low:
        return 'upazila'
    if 'পূর্ণ' in low or 'ঠিকানা' in low:
        return 'address'
    if 'মুহতামিম' in low:
        return 'muhtamim'
    if 'নাম্বার' in low or 'মোবাইল' in low or 'ফোন' in low:
        return 'phone'
    if 'খেলাফত' in low or 'সন' in low or 'সাল' in low or 'ফারাগাত' in low:
        return 'session'
    if 'দাওরা' in low or 'ইফতা' in low:
        return 'grade'
    return 'skip'


def col_map(cells):
    """হেডার সারি থেকে কলামের নাম → ইনডেক্স।"""
    m = {}
    for i, c in enumerate(cells):
        role = cell_role(c)
        if role != 'skip' and role not in m:
            m[role] = i
    return m


def is_header(cells):
    hits = 0
    for c in cells:
        low = re.sub(r'[^\u0980-\u09ff ]', '', c)
        if any(k in low for k in ('নাম', 'ঠিকানা', 'মোবাইল', 'উপজেলা', 'মুহতামিম')):
            hits += 1
    return hits >= 2 and any(cell_role(c) == 'name' for c in cells)


def parse_name_cell(text):
    name = father = ''
    for line in re.split(r'\n', text):
        line = norm(conv(line))
        if not line:
            continue
        m = re.split(r'পিতা\s*[:\-ঃ]?', line, maxsplit=1)
        if len(m) == 2:
            if not name:
                name = norm(re.sub(r'^[\d০-৯.।\s]*', '', m[0]))
            if not father:
                father = norm(m[1])
        elif not name:
            name = norm(re.sub(r'^[\d০-৯.।\s]*', '', line))
        elif not father and 'পিতা' in line:
            father = norm(line.split('পিতা', 1)[1])
    if not name:
        name = norm(re.sub(r'^[\d০-৯.।\s]*', '', conv(text)))
    return name, father


def parse_row(cells, cm, meta):
    def get(k):
        i = cm.get(k)
        return cells[i] if i is not None and i < len(cells) else ''

    name, father = parse_name_cell(get('name'))
    addr = get('address')
    upazila = get('upazila')
    full_addr = (upazila + ', ' + addr).strip(', ') if upazila and upazila not in addr else addr
    phone_txt = ' '.join(x for x in (get('phone'), get('muhtamim')) if x)
    phones = phones_of(phone_txt)
    if not phones:
        phones = phones_of(' '.join(cells))
    sess_cell = norm(' '.join([get('session'), get('grade')]))
    grade = ''
    for g in GRADE_WORDS:
        if g in ' '.join(cells):
            grade = g
            break
    m = SESSION_RE.search(sess_cell.translate(BN))
    session = re.sub(r'\s', '', m.group(1)) if m else ''
    if not name or name in JUNK_NAMES or len(name) < 3:
        return None
    if re.fullmatch(r'[\d০-৯ .।-]+', name):
        return None
    if not phones and not full_addr and meta['type'] != 'madrasa':
        return None
    return {'name': name, 'father': father, 'address': addr, 'upazila': upazila,
            'phones': phones,
            'session': session, 'grade': grade, 'type': meta['type'],
            'source': meta['source'], 'file_district': meta['district'],
            'section_thana': meta['thana'], 'section_division': meta['division']}


def iter_block_items(doc):
    body = doc.element.body
    for child in body.iterchildren():
        if child.tag.endswith('}p'):
            yield 'p', docx.text.paragraph.Paragraph(child, doc)
        elif child.tag.endswith('}tbl'):
            yield 't', docx.table.Table(child, doc)


def read_docx(path, typ):
    doc = docx.Document(path)
    meta = {'type': typ, 'source': os.path.basename(path), 'district': '',
            'thana': '', 'division': ''}
    rows = []
    for kind, item in iter_block_items(doc):
        if kind == 'p':
            txt = norm(conv(item.text))
            if not txt:
                continue
            m = re.search(r'জেলা\s*[:\-ঃ]?\s*([^\s,।]+)', txt)
            if m:
                meta['district'] = canon_district(m.group(1)) or meta['district']
            m = re.search(r'বিভাগ\s*[:\-ঃ]?\s*([^\s,।]+)', txt)
            if m:
                meta['division'] = m.group(1)
            if 'থানা ভিত্তিক' in txt or 'জেলা ভিত্তিক' in txt:
                continue
            continue
        cm = {}
        for row in item.rows:
            cells = uniq_cells(row)
            if not cells:
                continue
            if len(cells) == 1:
                h = cells[0]
                if ('থানা' in h or 'মাদরাসা' in h) and len(h) < 60:
                    meta['thana'] = re.sub(r'^\s*[\d০-৯.।]+\s*', '', h)
                continue
            if is_header(cells):
                cm = col_map(cells)
                continue
            if not cm:
                continue
            r = parse_row(cells, cm, meta)
            if r:
                rows.append(r)
    return rows


# ---------------- pdf ----------------

SECTION_WORDS = re.compile(
    r'^\s*(?:জেলা আমীর|জেলা|কেন্দ্রীয় নায়েব|কেন্দ্রীয়|নায়েব আমীর|আমীর|সভাপতি|'
    r'সেক্রেটারি|মুহতামিম|শাখা|সাথী)\s*[\d০-৯.।]*\s*')
SERIAL_RE = re.compile(r'^[০-৯\d]{1,3}\s*[.)]?\s+')
HDR_LINE = re.compile(r'ঠিকানা.*মোবাইল|মোবাইল.*ঠিকানা|শিক্ষাবর্ষ|নাম্বার\s*সংশোধনী')
LABEL_RE = re.compile(r'গ্রাম|পো:|পোষ্ট|থানা|জেলা|ইউনিয়ন')


def page_lines(words):
    """পৃষ্ঠার শব্দকে লাইন ও সেল-এ ভাগ করে।"""
    hdr_y = None
    for x0, y0, x1, y1, txt in words:
        if txt in ('ঠিকানা', 'বিকানা'):
            hdr_y = y0
            break
    body = [w for w in words if hdr_y is None or w[1] > hdr_y + 8]
    body.sort(key=lambda w: (w[1], w[0]))
    lines, cur = [], []
    for w in body:
        if cur and w[1] - cur[0][1] > 7:
            lines.append(cur)
            cur = []
        cur.append(w)
    if cur:
        lines.append(cur)
    out = []
    for ln in lines:
        ln.sort(key=lambda w: w[0])
        cells, cell = [], [ln[0]]
        for w in ln[1:]:
            if w[0] - cell[-1][2] > 22:
                cells.append(cell)
                cell = [w]
            else:
                cell.append(w)
        cells.append(cell)
        out.append([norm(' '.join(t for *_, t in c)) for c in cells])
    return out


TITLE_LINE = re.compile(r'^(?:জেলা|বিভাগ)\s*[:ঃ]\s*\S+$|তালিকা')
SEC_TITLE = re.compile(r'^(?:জেলা|বিভাগ)\s*[:ঃ]?\s*(\S+)$')


def pdf_records(path, meta):
    doc = pymupdf.open(path)
    records, cur = [], []
    sec_district = ''
    for page in doc:
        words = []
        for x0, y0, x1, y1, txt, *_ in page.get_text('words'):
            txt = conv(txt)
            if txt:
                words.append((x0, y0, x1, y1, txt))
        if not words:
            continue
        # কিছু পৃষ্ঠার ফন্টে লেখা ভুল আসে; এমন পৃষ্ঠা বাদ দেয়
        bad = sum(1 for w in words if re.search(r'[\u09a9\u09b4]', w[4]))
        if bad >= 3:
            continue
        for cells in page_lines(words):
            cells = [c for c in cells if c]
            if not cells:
                continue
            first = cells[0]
            if len(cells) == 1:
                m = SEC_TITLE.match(first)
                if m:
                    sec_district = canon_district(m.group(1)) or sec_district
                    continue
            if len(cells) == 1 and TITLE_LINE.search(first):
                continue
            if SERIAL_RE.match(first) or re.fullmatch(r'[০-৯\d]{1,3}[.)]?', first):
                # নামের লাইনটি সিরিয়ালের আগে থাকে, তাই শেষ লাইনটি নতুন রেকর্ডে নেয়
                nxt = cur.pop() if cur else None
                if cur:
                    records.append(cur)
                cur = ([nxt] if nxt else []) + [cells]
            else:
                if not cur and HDR_LINE.search(' '.join(cells)):
                    continue
                if cur and HDR_LINE.search(' '.join(cells)):
                    continue
                cur.append(cells)
    if cur:
        records.append(cur)

    rows = []
    for lines_ in records:
        cells = [c for ln in lines_ for c in ln]
        r = parse_pdf_row(cells)
        if r:
            r.update({'session': '', 'grade': '', 'type': meta['type'],
                      'source': meta['source'], 'file_district': sec_district,
                      'section_thana': '', 'section_division': ''})
            rows.append(r)
    return rows


def parse_pdf_row(cells):
    if not cells:
        return None
    text = ' '.join(cells)
    phones = phones_of(text)
    clean = []
    for c in cells:
        v = re.sub(r'[০-৯\d\s\-–,.;:|#]+', '', c).strip()
        if not v or v in ('।', '|'):
            continue
        clean.append(c)
    if not clean:
        return None

    name = father = ''
    first = norm(re.sub(r'^[০-৯\d]{1,3}[.)]?\s*', '', clean[0]))
    if 'পিতা' in first:
        head, _, tail = first.partition('পিতা')
        first, father = norm(head), norm(tail.lstrip(' :ঃ-'))
    # নামের সেলেই ঠিকানা লেখা থাকলে আলাদা করে
    m = re.search(r'\s(?:গ্রাম|পো:|পোষ্ট|থানা|জেলা|ইউনিয়ন)\s*[:ঃ]', first)
    if m:
        rest_extra = first[m.start():].strip()
        first = first[:m.start()].strip()
    else:
        rest_extra = ''
    name = SECTION_WORDS.sub('', first)
    name = norm(SECTION_WORDS.sub('', name))
    rest = clean[1:]
    if rest_extra:
        rest = [rest_extra] + rest
    for i, c in enumerate(rest):
        if 'পিতা' in c and not father:
            father = norm(c.partition('পিতা')[2].lstrip(' :ঃ-'))
            rest[i] = norm(c.partition('পিতা')[0])
    rest = [c for c in rest if c]

    labelled = [c for c in rest if LABEL_RE.search(c)]
    used, addr, dist = set(), '', ''
    if labelled:
        addr = ' '.join(labelled)
        used = set(id(c) for c in labelled)
    left = [c for c in rest if id(c) not in used]
    for c in left:
        d = canon_district(c) if len(c) <= 30 else ''
        if d and not dist:
            dist = d
            used.add(id(c))
    if not addr:
        cand = [c for c in left if id(c) not in used]
        if cand:
            addr = max(cand, key=len)

    if not name or name in JUNK_NAMES:
        return None
    if name_ok(name) is False:
        return None
    if not phones and not addr:
        return None
    return {'name': name, 'father': father, 'address': addr, 'phones': phones,
            'pdf_district': dist}


def split_father(father):
    """পিতার ঘরে ঢুকে যাওয়া ঠিকানা আলাদা করে।"""
    t = ' ' + (father or '')
    m = ADDR_LABEL_RE.search(t)
    if not m:
        return father, ''
    return norm(t[1:m.start()]), norm(t[m.start():])


def name_ok(s):
    """নামে অর্থহীন লেখা (হেডার, জেলা আমীর) বাদ দেয়।"""
    if s in JUNK_NAMES or len(s) < 4:
        return False
    if re.fullmatch(r'[\s\-–.,।:০-৯\d]+', s):
        return False
    if re.search(r'জেলা আমীর|কেন্দ্রীয় নায়েব|সংশোধনী|,', s):
        return False
    return True


# ---------------- build ----------------

def norm_name(s):
    s = re.sub(r'[\s।.,:ঃ()]', '', s or '')
    return bn_key(s)


def pdf_type(fname):
    f = fname.replace('\u09df', '\u09af\u09bc')
    if 'সাথী' in f:
        return 'sathi'
    if 'কাফেলা' in f:
        return 'kafela'
    if 'সাল' in f and 'ফুজালা' in f:
        return 'fuzala'
    return None


def docx_type(fname):
    f = fname.replace('\u09df', '\u09af\u09bc')
    if 'খোলাফা' in f:
        return 'kholafa'
    if 'মাদরাসা' in f:
        return 'madrasa'
    if 'সাথী' in f:
        return 'sathi'
    if 'কাফেলা' in f:
        return 'kafela'
    if 'ইফতা' in f or 'ফুজালা' in f or 'বিভাগ' in f or 'জেলা' in f:
        return 'fuzala'
    return None


def build():
    src = None
    for d in os.listdir(ROOT):
        if d.startswith('ফুজালা') or d.startswith('ফুযালা'):
            src = os.path.join(ROOT, d)
    if not src:
        sys.exit('ফুজালা ফোল্ডার নেই')

    recs, docx_stats, pdf_stats = [], [], []
    for f in sorted(os.listdir(src)):
        if not f.lower().endswith('.docx'):
            continue
        t = docx_type(f)
        if not t:
            continue
        got = read_docx(os.path.join(src, f), t)
        docx_stats.append((f, t, len(got)))
        recs.extend(got)

    pdf_dir = os.path.join(src, 'pdf')
    if os.path.isdir(pdf_dir):
        for f in sorted(os.listdir(pdf_dir)):
            t = pdf_type(f) if f.lower().endswith('.pdf') else None
            if not t:
                continue
            got = pdf_records(os.path.join(pdf_dir, f), {'type': t, 'source': f})
            pdf_stats.append((f, t, len(got)))
            recs.extend(got)

    # পিতার ঘরে ঢুকে যাওয়া ঠিকানা ঠিকানা ঘরে নেয়
    for r in recs:
        f, extra = split_father(r.get('father', ''))
        r['father'] = f
        if extra:
            r['address'] = (r.get('address', '') + ', ' + extra).strip(', ')
        r['name'] = norm(re.sub(r'[&@#]+', '', r.get('name', '')))

    # ১ম পাস: ঠিকানা ভাগ, থানা→জেলা ম্যাপ
    thana_map = collections.defaultdict(collections.Counter)
    for r in recs:
        hint = r.get('pdf_district') or r.get('file_district') or ''
        r['_addr'] = split_address(r['address'],
                                   r.get('section_thana') or r.get('upazila') or '', hint)
        if r['_addr']['thana'] and r['_addr']['district']:
            thana_map[r['_addr']['thana']][r['_addr']['district']] += 1
    # পাস ২: ম্যাপ দিয়ে খালি জেলা ভরাট
    for r in recs:
        a = r['_addr']
        if not a['district'] and a['thana']:
            key = bn_key(a['thana']).replace(' ', '')
            best = None
            for k, c in thana_map.items():
                if bn_key(k).replace(' ', '') == key:
                    best = c
                    break
            if best:
                a['district'] = best.most_common(1)[0][0]
        up = UPAZILA.get(a['thana']) or UPAZILA.get(re.sub(r'\s+', ' ', a['thana']))
        if not up:
            for k, v in UPAZILA.items():
                if bn_key(k) == bn_key(a['thana']):
                    up = v
                    break
        if up:
            a['district'] = up
        if a['district']:
            a['division'] = DISTRICTS.get(a['district'], '')
        if a['thana'] == 'সদর' and a['district']:
            a['thana'] = a['district'] + ' সদর'

    header = ['নাম', 'পিতা', 'ফোন', 'শিক্ষাবর্ষ', 'দাওরা/ইফতা', 'জেলা', 'থানা',
              'ইউনিয়ন', 'গ্রাম']
    by_type = collections.defaultdict(list)
    for r in recs:
        by_type[r['type']].append({
            'name': r['name'], 'father': r['father'], 'phones': r['phones'],
            'session': r['session'], 'grade': r['grade'],
            'district': r['_addr']['district'], 'thana': r['_addr']['thana'],
            'union': r['_addr']['union'], 'village': r['_addr']['village'],
            'division': r['_addr']['division'], 'source': r['source'],
        })

    report = []
    out = {}
    for t, items in sorted(by_type.items()):
        seen, uniq, dup = set(), [], 0
        for it in items:
            head = re.sub(r'[\s.]', '', it['name'] or '')
            if (it['name'] in JUNK_NAMES or len(norm_name(it['name'])) < 3
                    or head in ('ক্রনং', 'ক্রমিক', 'নং')
                    or 'সংখ্যা' in it['name'] or 'সংখ্যা' in (it['village'] or '')
                    or 'তালিকা' in (it['village'] or '')):
                continue
            if not it['phones'] and not it['district'] and not it['village']:
                continue
            key = (norm_name(it['name']),
                   it['phones'][0] if it['phones'] else it['village'] or it['thana'])
            if key in seen:
                dup += 1
                continue
            seen.add(key)
            uniq.append(it)
        uniq.sort(key=lambda x: (x['district'] or 'zz', x['thana'], x['name']))
        with open(os.path.join(CSVDIR, t + '.csv'), 'w', encoding='utf-8-sig', newline='') as f:
            w = csv.writer(f)
            w.writerow(header)
            for it in uniq:
                w.writerow([it['name'], it['father'], ', '.join(it['phones']),
                            it['session'], it['grade'], it['district'], it['thana'],
                            it['union'], it['village']])
        report.append({'type': t, 'rows': len(uniq), 'dup': dup,
                       'district': sum(1 for x in uniq if x['district']),
                       'phone': sum(1 for x in uniq if x['phones']),
                       'session': sum(1 for x in uniq if x['session']),
                       'thana': sum(1 for x in uniq if x['thana']),
                       'village': sum(1 for x in uniq if x['village'])})
        for it in uniq:
            it.pop('source', None)
        out[t] = uniq

    with open(os.path.join(OUT, 'fuzala-all.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    print('docx থেকে:')
    for f, t, n in docx_stats:
        print(f'  {n:5}  {t:8} {f}')
    print('pdf থেকে:')
    for f, t, n in pdf_stats:
        print(f'  {n:5}  {t:8} {f}')
    print('\nআলাদা CSV:')
    for r in report:
        print(f"  {r['type']:9} মোট {r['rows']:5} | ডুপ {r['dup']:4} | জেলা {r['district']:5} | "
              f"থানা {r['thana']:5} | ফোন {r['phone']:5} | সন {r['session']:5} | গ্রাম {r['village']:5}")
    print(f"\nআউটপুট: {os.path.relpath(CSVDIR, ROOT)}/")


if __name__ == '__main__':
    build()
