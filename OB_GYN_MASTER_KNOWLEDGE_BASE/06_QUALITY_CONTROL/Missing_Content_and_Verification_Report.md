# Quality Control: Missing Content, Unreadable Files & Verification Report

**Audit Date:** 2026-12-14

## 1. Partially Scanned / Low-Text Lecture PDFs
| File | Pages | Issue | Mitigation Strategy |
|---|---:|---|---|
| `L9.1 Preterm Labor.pdf` | 76 | Image-heavy slides (618 extractable chars in first 25 pages) | Supplement fully with *Williams Obstetrics* 26th Ed. Ch. 45 (PDF p.798–829) and flag lecture-specific items requiring visual slide review. |
| `L9.2 Premature Rupture of Membranes.pdf` | 98 | Image-heavy slides (937 extractable chars in first 25 pages) | Supplement fully with *Williams Obstetrics* 26th Ed. Ch. 45 & ACOG PB 217; flag visual-only slides. |
| `L29 Neoplasm of vulva and vagina.pdf` | 48 | Image-heavy clinical photo slides (1,031 chars in first 25 pages) | Cross-reference with *CU GYN* & standard gynecologic oncology guidelines; flag unverified items. |

## 2. Custom Font Encoding Flag (`CU GYN I–III`)
- `CU GYN I.pdf`, `CU GYN II.pdf`, and `CU GYN III.pdf` (5th Ed., 2022) embed custom Private Use Area (PUA) Thai font encodings that render visually in PDF viewers but produce garbled Unicode when extracted via automated PDFKit text extraction.
- **Mitigation:** Rely on the clean text-extractable MDCU 78 lecture PDFs (authored by the same Chulalongkorn faculty!) + *Williams Obstetrics* 26th Ed., and explicitly label any section not directly verified from `CU GYN` body text.

## 3. Outline Topics Without a Standalone Lecture PDF in `Slide ไ่ม่จด by 78/`
1. **OB-04 Basic Obstetrical Imaging** → Covered via *Williams Obstetrics* 26th Ed. Ch. 14 (PDF p.261–286) + L3/L11 slides.
2. **OB-05 Prenatal Screening & Diagnosis** → Covered via *Williams Obstetrics* 26th Ed. Ch. 16–17 (PDF p.323–366) + L15 Thalassemia.
3. **OB-06 Rh Alloimmunization** → Covered via *Williams Obstetrics* 26th Ed. Ch. 18 (PDF p.367–381).
4. **OB-08 Intrapartum Fetal Assessment (EFM/CTG)** → Covered via *Williams Obstetrics* 26th Ed. Ch. 24 (PDF p.461–481) + OSCE EFM archives.
5. **OB-13 Operative Vaginal Delivery / OB-14 Cesarean Delivery / OB-15 Singleton Breech Delivery** → Covered via *Williams Obstetrics* 26th Ed. Ch. 28–31 (PDF p.533–599) + L5 Dystocia.
6. **GYN-06 Premenstrual Syndrome (PMS/PMDD)** → No standalone lecture PDF in folder; will be flagged as `[Textbook / Guideline-derived — verify against local KCMH notes]`.
7. **GYN-14 Preoperative and Postoperative Management** → No standalone lecture PDF in folder; will be flagged as `[Textbook / Guideline-derived — verify against local KCMH notes]`.

## 4. Major Cross-Source Conflicts Flagged for Tracking
1. **Preeclampsia Terminology & Severe Proteinuria:** `L14 Hypertensive disorders in pregnancy.pdf` (p.24) retains older "Mild vs Severe" terms, whereas *Williams Obstetrics* 26th Ed. Ch. 40–41 & ACOG PB No. 222 use "without vs with severe features" and removed >5 g/24h proteinuria as a severe criterion.
2. **GDM 100-g OGTT Criteria:** Both NDDG (105/190/165/145) and Carpenter-Coustan (95/180/155/140) appear across MDCU exams and *Williams Obstetrics* Ch. 60.
3. **PCOS First-Line Ovulation Induction:** Older AC keys cite Clomiphene citrate, while `L20 Porntip AUB PCOS 2025.pdf` and 2023 International PCOS Guideline establish Letrozole as first-line.
4. **Outpatient PID Regimen:** Older slides list Metronidazole as optional; CDC 2021 recommends routine Metronidazole 500 mg PO BID × 14 days for all outpatient PID.
