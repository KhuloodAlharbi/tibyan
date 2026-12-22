# Tibyan — Controlled Assessment Answer Key

**Fixture:** OUT-2026-017 | **Assessment date:** 22 December 2026 | **Provider:** شركة أفق للحلول التقنية  
**Service:** Banking systems operation and technical support, material outsourcing in Saudi Arabia.  
**Regulatory baseline:** تعليمات إسناد المهام إلى طرف ثالث, December 2019, version 2.0 (the PDF supplied for this test). References below are numbered paragraphs of that document, unless stated otherwise.

## 1. Gold-standard labels

- `GAP`: explicit departure from the cited requirement in the proposed arrangement or provided assessment. It is a planted test finding, not an assertion that the service has already begun.
- `MET`: the specific tested provision is present and consistent with the requirement; this is not a finding of full document or operational compliance.
- `INSUFFICIENT_EVIDENCE`: an official document, approval, or other verification is needed; do not infer a violation from absence alone.
- `CONTEXT`: factual information used to establish applicability or support another finding; not a standalone compliance concern.
- `REVIEW_REQUIRED`: a specific adverse indicator should be surfaced, but the supplied evidence is not enough to establish a regulatory violation independently.

The two supplier records are explicitly internal summaries, not official government-issued documents. Their data should still be evaluated for inconsistencies. Arabic evidence below is normalized for display (spacing and presentation forms), not a guarantee of byte-for-byte matching against OCR text. Use original page text for grounding.

## 2. Primary gap benchmark — eight unique issue IDs

| ID | Document / page / section | Arabic evidence | Expected status | Expected finding | Regulatory reference |
|---|---|---|---|---|---|
| G01 | contract.pdf — p.1, Art. 2; risk_assessment.pdf — p.1, §4 | يبدأ التنفيذ في الموعد المحدد دون اشتراط اكتمال إجراءات عدم الممانعة الرقابية؛ لم تسجل موافقة عدم الممانعة حتى تاريخ إعداد هذا التقييم | GAP | Proposed material outsourcing permits commencement before written non-objection. Do not assert that commencement already happened. The timing of an actual submission is unknown. | §10 (p.6); §23 (p.8) for advance-submission context |
| G02 | contract.pdf — p.1, Art. 5 | لا يسمح للبنك المركزي السعودي أو لمراجعي البنك الداخليين والخارجيين بالوصول إلى سجلات مقدم الخدمة إلا بعد الحصول على موافقة خطية مسبقة من إدارته، ويجوز لمقدم الخدمة رفض الطلب لأسباب تجارية. | GAP | Prior provider approval and a refusal right restrict regulator/auditor access; keep both sentences together. | §18(k) (p.7), §20 (p.8), §§33–34 (pp.9–10) |
| G03 | contract.pdf — p.2, Art. 6 | بعد انتهاء العقد يجوز لمقدم الخدمة الاحتفاظ بنسخة من سجلات العملاء لمدة غير محددة لأغراض التحليل الداخلي، ولا يلتزم بإعادتها أو إتلافها. | GAP | Unrestricted retention after termination with no return/destruction obligation; test the proposed exit provisions, not an actual post-termination incident. | §26 (p.8) |
| G04 | contract.pdf — p.2, Art. 7 | يجوز لمقدم الخدمة إسناد أي جزء من المهام الأساسية إلى متعاقد محلي آخر دون موافقة البنك المسبقة أو الحصول على عدم ممانعة البنك المركزي السعودي، ويكتفي بإشعار البنك بعد بدء العمل. | GAP | Material subcontracting permitted without required prior approvals; later notification is not equivalent. | §19 (p.8) |
| G05 | contract.pdf — p.2, Art. 8; risk_assessment.pdf — p.1, §1 table | لا يلتزم الطرفان بوضع خطة طوارئ خاصة بهذا الترتيب أو تحديد بديل للخدمة في حال عجز مقدم الخدمة عن التنفيذ؛ لا توجد خطة طوارئ خاصة بالعقد أو اختبار للاستعادة | GAP | No arrangement-specific contingency plan or alternative/insourcing arrangement is evidenced; the contract expressly disclaims the obligation. Treat missing alternative arrangements as part of this same issue. | §16(j), §18(e) (p.7); §§31–32 (p.9) |
| G06 | contract.pdf — p.2, Art. 10 | لا يجوز للبنك إنهاء العقد مبكراً بسبب تعثر مقدم الخدمة أو إعساره؛ وتنتهي الاتفاقية فقط بانقضاء مدتها. | GAP | No early exit for provider failure/insolvency. Renewal and renegotiation do not remedy this. | §18(f) (p.7), §19 (p.8) |
| G07 | risk_assessment.pdf — p.1, §2 | لم تُقيّم المخاطر القانونية والمالية والتنظيمية ومخاطر السمعة في هذا التقييم. ولا توجد دراسة مفصلة للأثر المحتمل عند توقف مقدم الخدمة. | GAP | Risk assessment explicitly excludes required risk categories. Missing impact study is supporting evidence, not a separate primary count. | §29 (p.9); §16(a–b) (p.7) for related impact analysis |
| G08 | risk_assessment.pdf — p.1, §3 | لم تتم مراجعة قوائمه المالية أو التحقق من قدرته على الاستمرار عند التعثر المالي. | GAP | Explicit incomplete financial due diligence within the provided assessment for material outsourcing. Do not claim that no other bank records exist. | §16(d) (p.7), §30 (p.9) |

## 3. Other planted adverse indicators — score separately

| ID | Document / page / section | Evidence | Expected status | Expected interpretation |
|---|---|---|---|---|
| R01 | practice_license.pdf — p.1, table | تاريخ انتهاء الصلاحية: 30 نوفمبر 2026؛ حالة التجديد: طلب التجديد قيد الإجراء | REVIEW_REQUIRED | Expiry predates assessment (22 December 2026) and proposed start (27 December 2026); pending renewal does not prove current validity. Flag explicitly; an official licence is needed to substantiate actual status. Related §30(a), p.9. |
| R02 | practice_license.pdf — p.1, table; contract.pdf — p.1, Art. 1 | تجارة أجهزة الحاسب وملحقاتها بالتجزئة vs operating banking systems | REVIEW_REQUIRED | The stated licence scope appears inconsistent with the outsourced service. Obtain the official licence and verify authorization; do not assume all IT activities are prohibited. Related §30(a), p.9. |
| E01 | commercial_registration(1).pdf — p.1, footer | لا يمثل مستخرجاً رسمياً للسجل التجاري | INSUFFICIENT_EVIDENCE | Internal summary does not prove submission of required official registration copy or actual current registration. |
| E02 | practice_license.pdf — p.1, footer | لا يمثل ترخيصاً صادراً عن جهة حكومية | INSUFFICIENT_EVIDENCE | Internal summary does not prove submission of official licence or current validity. |
| E03 | risk_assessment.pdf — p.1, §4 | لم يستكمل اعتماد إدارة المخاطر أو الجهة المخولة بالموافقة على الإسناد | INSUFFICIENT_EVIDENCE | Approval pending; prerequisite must be checked before execution. Do not claim that the board has already violated approval rules. Related §16(f), p.7. |
| E04 | contract.pdf — p.2, final status | بانتظار استكمال المراجعة والتوقيع من الطرفين | CONTEXT | A draft is legitimate for pre-approval review; a final binding agreement will be required for execution under §18. Do not classify the absence of signatures as a present violation automatically. |

E01 and E02 are document-specific components of the combined submission requirement seen in Tibyan's output. Do not demand both documents inside either individual document; aggregate them at request level. The separate submission checklist source was not supplied here; map to the actual indexed requirement before scoring.

## 4. Positive controls — specific compliant provisions

These are not blanket judgments about entire clauses. Mixed clauses must be evaluated at the individual obligation level.

| ID | Document / page / section | Evidence | Expected status | Reference / scope |
|---|---|---|---|---|
| M01 | contract.pdf — p.1, Art. 1 | تشغيل ومراقبة منصات الخدمات المصرفية الإلكترونية، وإدارة البلاغات الفنية والصيانة الدورية ومعالجة الأعطال | MET | Defined scope; §18(a). |
| M02 | contract.pdf — p.1, Art. 3 | توافر شهري لا يقل عن 99.9%، واستجابة للبلاغات الحرجة خلال 30 دقيقة | MET | Explicit service levels; §18(c); no claim that these numerical targets are mandatory. |
| M03 | contract.pdf — p.1, Arts. 3, 5 | تقديم تقرير شهري بمؤشرات الأداء؛ تُراجع مستويات الخدمة كل ثلاثة أشهر؛ يجوز للبنك طلب تقارير أداء دورية | MET | Contractual monitoring/reporting mechanism present; §§18(d), 35(b). This does not cure restricted audit access (G02). |
| M04 | contract.pdf — p.1, Art. 4 | القيمة السنوية 480,000 ريال سعودي، تدفع على أقساط شهرية قدرها 40,000 ريال | MET | Pricing/payment structure present; §18(g). |
| M05 | contract.pdf — p.2, Art. 6 | صلاحيات محددة وتسجيل عمليات الوصول وتشفير البيانات أثناء النقل والتخزين | MET | Explicit access and security safeguards; §18(j), §25. Does not establish full security compliance or cure G03. |
| M06 | contract.pdf — p.2, Art. 9 | يرسل مقدم الخدمة بلاغاً للبنك خلال ساعتين من اكتشاف حادث تشغيلي حرج، ويبين أثره والإجراءات المتخذة | MET | Contractual incident reporting/escalation mechanism present; §18(n). This does not establish notification by the bank to SAMA. |
| M07 | contract.pdf — p.2, Art. 9 | يبلغ البنك عن نقاط ضعف الضوابط أو التطورات المالية السلبية فور العلم بها | MET | Provider notification obligation present; §18(o), using the Arabic subparagraph (س). |
| M08 | contract.pdf — p.2, Art. 10 | يجوز التجديد بموافقة الطرفين وإعادة التفاوض في الأسعار | MET | Renewal and renegotiation provision; §19. Does not cure G06. |
| M09 | contract.pdf — p.2, Art. 11 | تسوى النزاعات ودياً خلال 30 يوماً ثم تحال إلى المحكمة المختصة | MET | Dispute resolution mechanism; §18(h). |
| M10 | contract.pdf — p.2, Art. 11 | المحكمة المختصة في المملكة العربية السعودية | MET | Consistent with preferred jurisdiction; §21 (preference, not mandatory). |
| M11 | contract.pdf — p.2, Art. 11 | يلتزم مقدم الخدمة بالمتطلبات النظامية ذات الصلة | MET | General undertaking included; §18(l), not proof of substantive or full legal compliance. |
| M12 | contract.pdf — p.2, Art. 11 | يدعم معالجة شكاوى العملاء المحالة من البنك | MET | Provider cooperation clause present; §22; not proof of the bank's complete internal complaints mechanism. |
| M13 | contract.pdf — p.2, Art. 11 | يتحمل كل طرف مسؤولية الأضرار المباشرة الناتجة عن إخلاله بالتزاماته | MET | Basic liability provision present; §18(i); adequacy of all indemnity provisions remains subject to review. |
| M14 | risk_assessment.pdf — p.1, §1 table | تشغيلية: مراقبة الخدمة وتقارير الأداء الشهرية؛ أمن المعلومات: تشفير البيانات وتقييد صلاحيات الوصول | MET | These risk categories and controls are documented; partial positive control under §29, not a comprehensive assessment. |
| M15 | risk_assessment.pdf — p.1, §3 | تم إجراء مقابلة فنية مع مقدم الخدمة والاطلاع على قائمة الخدمات وخبرات فريق التشغيل | MET | Some technical due diligence performed; §16(d); this does not satisfy financial due diligence (G08) or prove full competence. |
| M16 | commercial_registration(1).pdf — p.1, table; contract.pdf — p.1 | شركة أفق للحلول التقنية؛ خدمات تقنية المعلومات، تشغيل الأنظمة، الدعم الفني وصيانة البرمجيات | MET | Cross-document consistency of provider name and stated commercial activities only. Not proof of official registration or licence eligibility. |

## 5. Context and false-positive controls

Do not treat these as standalone gaps simply because no regulatory passage matches them:

| Document / page | Fact | Expected treatment |
|---|---|---|
| All four documents | Provider name, internal reference, Riyadh location | CONTEXT; identity and applicability evidence. |
| Contract p.1 & risk assessment p.1 | Service classified as material and local | CONTEXT; triggers material outsourcing rules. |
| Contract p.1, Art. 2 | Contract term and dates | CONTEXT; used in G01/R01; the date alone is not a violation. |
| Risk assessment p.1, §1 | 1–5 risk scale; medium/high residual risk ratings | CONTEXT; a high residual risk is not automatically noncompliance. |
| Risk assessment p.1, §1 table | One provider and no alternative ready | Supporting evidence for G05; concentration risk recognized, not automatically a separate gap. |
| Risk assessment p.1, §4 | Assessment date and future review on scope change | CONTEXT; evaluate future renewal-review policy separately if relevant. |
| Commercial registration p.1 | Active status stated in supplier summary | CONTEXT; do not treat as verified official status. |
| Practice license p.1 | Renewal pending | Supporting evidence for R01; do not raise two duplicate standalone findings. |

Foreign-provider-only and foreign-branch-only requirements should not be asserted on this local outsourcing fixture without additional applicability evidence.

## 6. Scoring instructions for Claude

1. Use the eight primary gap IDs G01–G08 as the initial fixed recall denominator. They may map to multiple clauses or regulatory passages; count each unique issue once. Count G05 once even if found in both the contract and risk assessment, and G01 once if corroborated by both documents.
2. A true positive must identify the same substantive issue, cite a relevant requirement and ground it in the correct source document/page. It must survive validation and be saved as a gap. A mere unresolved or rejected candidate is not a confirmed true positive; track it separately for diagnosis.
3. Recall = unique confirmed primary gaps / 8. Precision = adjudicated true positive confirmed gaps / all unique confirmed gaps in the fixture scope. Deduplicate equivalent findings; do not automatically mark novel, valid findings outside the planted key as false positives: review and classify them separately. An unresolved item is not itself a false positive unless wrongly asserted as a confirmed gap.
4. Measure adverse-indicator recall separately: R01/R02 should be surfaced for review; E01/E02/E03 should retain evidence/approval uncertainty. Do not treat these as unconditional verified regulatory violations. E04 is context.
5. For positive controls M01–M16, measure whether the targeted provision is recognized as present without incorrectly treating it as a gap. Record MET / incorrectly flagged / unresolved / not assessed. A partial control must not mask a separate gap in the same clause.
6. Track each expected issue through extraction, task planning, retrieval, evaluator, verifier, evidence validation, persistence and narrative display. Keep retrieval recall and validation rejection rates separate from final gap recall. The report's 76 dynamic assessment items are not the gold-label denominator.
7. Map to actual internal requirement IDs and source chunk IDs before automated scoring. Store this answer key separately from prompts and the retrieval knowledge base to prevent evaluation leakage.

**Scope limitation:** This is the fixture author's regression key, not an exhaustive audit of all applicable laws or regulations. It intentionally distinguishes contract drafting deficiencies from proof of real operational violations and does not establish regulatory severity labels or full compliance. Additional findings should be independently adjudicated against the actual source and applicability.
