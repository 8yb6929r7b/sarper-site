// Saf (yan etkisiz) paket mantığı – tarayıcıda ve Node testlerinde ortak kullanılır.

export const GRADES = [
  { value: "5", label: "5. sınıf" }, { value: "6", label: "6. sınıf" }, { value: "7", label: "7. sınıf" },
  { value: "8", label: "8. sınıf" }, { value: "9", label: "9. sınıf" }, { value: "10", label: "10. sınıf" },
  { value: "11", label: "11. sınıf" }, { value: "12", label: "12. sınıf" }, { value: "mezun", label: "Mezun" },
];

export const STUDY_TYPES = {
  yazili: { label: "Yazılıya hazırlık", desc: "Okul sınavı için klasik ve test soruları" },
  tekrar: { label: "Konu tekrarı", desc: "Özet, video ve pekiştirme soruları" },
  lgs: { label: "LGS hazırlık", desc: "Beceri temelli, yeni nesil sorular" },
  yks: { label: "YKS (TYT/AYT) hazırlık", desc: "ÖSYM tarzı sorular ve deneme" },
};

export function typesForGrade(grade) {
  if (grade === "mezun") return ["yks"];
  const g = Number(grade);
  const list = ["yazili", "tekrar"];
  if (g === 7 || g === 8) list.push("lgs");
  if (g >= 11) list.push("yks");
  return list;
}

export function gradeLabel(grade) {
  return GRADES.find((g) => g.value === String(grade))?.label ?? String(grade);
}

export function buildPackageMeta(w, topics) {
  return {
    title: `${w.subject} · ${STUDY_TYPES[w.type].label}`,
    subtitle: `${gradeLabel(w.grade)} · ${topics.length} konu · ${new Date().toLocaleDateString("tr-TR")}`,
    grade: w.grade,
    type: w.type,
    subject: w.subject,
    topicCount: topics.length,
  };
}

export function videoQuery(w, t) {
  if (w.type === "lgs") return `LGS ${t.subject} ${t.name} konu anlatımı`;
  if (w.type === "yks") return `${t.exam} ${t.subject} ${t.name} konu anlatımı`;
  return `${w.grade}. sınıf ${t.subject} ${t.name} konu anlatımı`;
}

// Çalışma tipine göre soru seçimi ve sıralaması.
export function pickQuestions(questions, type, limit = 8) {
  const qs = [...questions];
  const byDiff = (asc) => (a, b) => (asc ? a.difficulty - b.difficulty : b.difficulty - a.difficulty);
  let ordered;
  if (type === "yazili") {
    // Yazılıda klasik sorular önde, kolaydan zora.
    ordered = [
      ...qs.filter((q) => q.kind === "klasik").sort(byDiff(true)),
      ...qs.filter((q) => q.kind !== "klasik").sort(byDiff(true)),
    ];
  } else if (type === "tekrar") {
    ordered = qs.sort(byDiff(true));
  } else {
    // Sınav hazırlığında yalnızca test soruları, kolaydan zora.
    ordered = qs.filter((q) => q.kind === "test").sort(byDiff(true));
  }
  return ordered.slice(0, limit).map(({ id, kind, difficulty, stem, choices, answer, explanation }) =>
    ({ id, kind, difficulty, stem, choices, answer, explanation }));
}

// Gün gün çalışma planı.
export function buildPlan(type, topics) {
  const plan = [];
  const perDay = type === "tekrar" ? 2 : 1;
  const steps = {
    yazili: "konu anlatımını oku ve önemli noktaları defterine yaz (25 dk), bir video izle (20 dk), klasik soruları kâğıda çözerek yaz (30 dk), yanlışlarını kontrol et",
    tekrar: "özeti ve önemli noktaları oku (15 dk), kısa bir video izle, soruları çöz ve yanlışlarını not al",
    lgs: "konu anlatımını oku (20 dk), en çok beğenilen videoyu izle, yeni nesil soruları süre tutarak çöz (soru başı ~1,5 dk)",
    yks: "konu anlatımını oku (20 dk), videoyu izle, soruları süre tutarak çöz, yanlış ve boşları tekrar et",
  }[type];
  let day = 1;
  for (let i = 0; i < topics.length; i += perDay) {
    const names = topics.slice(i, i + perDay).map((t) => t.name).join(" + ");
    plan.push({ day: `${day}. gün`, text: `${names}: ${steps}.` });
    day++;
  }
  const finale = {
    yazili: "Genel tekrar: tüm konuların önemli noktalarını gözden geçir, yanlış yaptığın soruları yeniden çöz ve kendine 40 dakikalık bir deneme yazılısı yap.",
    tekrar: "Haftalık tekrar: önemli noktaları tekrar oku ve yanlış yaptığın soruları yeniden çöz.",
    lgs: "Deneme günü: MEB'in LGS örnek soru kitapçıklarından birini süre tutarak çöz ve yanlışlarını konu konu analiz et.",
    yks: "Deneme günü: MEBİ'den bir tarama testi ya da ÖSYM çıkmış sorularından bir set çöz, yanlışlarını analiz et.",
  }[type];
  plan.push({ day: `${day}. gün`, text: finale });
  return plan;
}
