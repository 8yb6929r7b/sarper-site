#!/usr/bin/env python3
"""mufredat.json + icerik.json -> seed.sql"""
import json, pathlib

here = pathlib.Path(__file__).parent
muf = json.loads((here / "mufredat.json").read_text(encoding="utf-8"))
ic = json.loads((here / "icerik.json").read_text(encoding="utf-8"))

def q(v):
    if v is None:
        return "null"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, list):
        return "array[" + ",".join(q(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    return "'" + str(v).replace("'", "''") + "'"

def key_to_where(key):
    grp, subject, name = key.split("|")
    if grp.isdigit():
        cond = f"grade = {int(grp)}"
    else:
        cond = f"grade is null and exam = {q(grp)}"
    return f"(select id from public.topics where {cond} and subject = {q(subject)} and name = {q(name)} limit 1)"

out = ["-- Otomatik üretildi: python3 supabase/build_seed.py", "begin;"]
for g in muf["gruplar"]:
    grade = g.get("grade")
    for i, name in enumerate(g["konular"], 1):
        out.append(
            "insert into public.topics (grade, exam, subject, name, sort) values "
            f"({q(grade)}, {q(g.get('exam'))}, {q(g['subject'])}, {q(name)}, {i}) on conflict do nothing;"
        )

for key, c in ic["ozetler"].items():
    out.append(
        "insert into public.topic_content (topic_id, summary, key_points, source) "
        f"select {key_to_where(key)}, {q(c['summary'])}, {q(c['key_points'])}, 'manual' "
        "on conflict (topic_id) do update set summary = excluded.summary, key_points = excluded.key_points, source = 'manual', updated_at = now();"
    )

out.append("delete from public.questions where source = 'manual';")
for s in ic["sorular"]:
    out.append(
        "insert into public.questions (topic_id, kind, difficulty, stem, choices, answer, explanation, source) "
        f"values ({key_to_where(s['konu'])}, {q(s['kind'])}, {q(s['difficulty'])}, {q(s['stem'])}, "
        f"{q(s['choices']) if s['choices'] else 'null'}, {q(s['answer'])}, {q(s.get('explanation'))}, 'manual');"
    )

resources = [
    # (grade, exam, kind, publisher, title, url, note)
    (None, None, "ekitap", "MEB", "MEB Ders Kitapları (Türkiye Yüzyılı Maarif Modeli)", "https://tymm.meb.gov.tr/ders-kitaplari", "Tüm sınıfların resmî ders kitapları, ücretsiz PDF."),
    (None, None, "site", "MEB", "EBA – Eğitim Bilişim Ağı", "https://www.eba.gov.tr", "Ders videoları ve etkileşimli içerikler."),
    (None, "LGS", "site", "MEB", "MEBİ – LGS hazırlık platformu", "https://mebi.eba.gov.tr", "Ücretsiz soru, deneme ve konu özetleri."),
    (None, "LGS", "pdf", "MEB ODSGM", "LGS örnek soru kitapçıkları ve çıkmış sorular", "https://odsgm.meb.gov.tr", "MEB'in yayımladığı resmî örnek sorular."),
    (None, "YKS", "site", "MEB", "MEBİ – YKS hazırlık platformu", "https://mebi.eba.gov.tr", "Tarama testleri, denemeler, konu özetleri."),
    (None, "YKS", "ekitap", "MEB OGM", "OGM Materyal – konu özetli soru bankaları", "https://ogmmateryal.eba.gov.tr", "9–12. sınıf ve YKS için ücretsiz e-kitaplar."),
    (None, "YKS", "pdf", "ÖSYM", "ÖSYM çıkmış sorular", "https://www.osym.gov.tr", "Geçmiş yılların resmî YKS soruları."),
    (9, None, "ekitap", "MEB OGM", "OGM Materyal – 9. sınıf", "https://ogmmateryal.eba.gov.tr", None),
    (10, None, "ekitap", "MEB OGM", "OGM Materyal – 10. sınıf", "https://ogmmateryal.eba.gov.tr", None),
    (11, None, "ekitap", "MEB OGM", "OGM Materyal – 11. sınıf", "https://ogmmateryal.eba.gov.tr", None),
    (12, None, "ekitap", "MEB OGM", "OGM Materyal – 12. sınıf", "https://ogmmateryal.eba.gov.tr", None),
]
out.append("delete from public.resources where topic_id is null and subject is null;")
for grade, exam, kind, pub, title, url, note in resources:
    out.append(
        "insert into public.resources (grade, exam, kind, publisher, title, url, note) values "
        f"({q(grade)}, {q(exam)}, {q(kind)}, {q(pub)}, {q(title)}, {q(url)}, {q(note)});"
    )
out.append("commit;")
(here / "seed.sql").write_text("\n".join(out) + "\n", encoding="utf-8")
print("seed.sql yazıldı:", len(out), "satır")
