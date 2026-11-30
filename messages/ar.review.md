# Arabic strings to review

Every key in `messages/ar.json`, with its English source.
**Review first:** rows marked // review (wording choices or open questions).
All other rows still need a native check before release.

Conventions: formal Modern Standard Arabic in Saudi administrative style; البنك المركزي السعودي (ساما) then ساما;
نظام / لائحة / تعميم (never قانون); استرشادية (advisory); النواقص / استكمال النواقص; إعادة للاستكمال; قيد الدراسة;
معتمد داخلياً; مسودة; صاحب الصلاحية; رفع الطلب; مقدم الخدمة; الحساب الوظيفي; طلب صلاحية; مسؤول الالتزام;
tanween written before the alif (داخلياً); Western digits; no tatweel (ـ) in stored text: kashida is added at render time.

| Key | English | Arabic | Note |
|---|---|---|---|
| `meta.title` | TIBYAN | تبيان |  |
| `meta.description` | AI regulatory assessment for bank requests. TIBYAN checks outsourcing and new-product requests against the regulations, cites every finding, and leaves the decision to your compliance officer. | تقييم نظامي للطلبات المصرفية بالذكاء الاصطناعي. يفحص تبيان طلبات الإسناد والمنتجات الجديدة وفق أنظمة البنك المركزي السعودي (ساما) وتعاميمه، ويُسند كل ملاحظة إلى مصدرها النظامي، ويترك القرار لصاحب الصلاحية. |  |
| `common.brand` | TIBYAN | تبيان | // review: Brand name written تبيان, as in the Arabic logo wordmark. Confirm. |
| `common.homeLink` | TIBYAN home | الصفحة الرئيسية لتبيان |  |
| `common.backToHome` | Back to home | العودة إلى الصفحة الرئيسية |  |
| `common.signIn` | Sign in | تسجيل الدخول |  |
| `common.backToSignIn` | Back to sign in | العودة إلى تسجيل الدخول |  |
| `common.or` | or | أو |  |
| `common.language.switchTo` | العربية | English |  |
| `common.language.switchToLang` | ar | en |  |
| `common.language.switchLabel` | Switch to Arabic | التبديل إلى اللغة الإنجليزية |  |
| `nav.howItWorks` | How it works | آلية العمل |  |
| `nav.features` | Features | المزايا |  |
| `nav.about` | About | عن تبيان | // review: Links to the FAQ section. |
| `nav.contact` | Contact | التواصل |  |
| `nav.primary` | Primary | التنقل الرئيسي |  |
| `nav.mobile` | Mobile | قائمة التنقل |  |
| `nav.openMenu` | Open menu | فتح القائمة |  |
| `nav.closeMenu` | Close menu | إغلاق القائمة |  |
| `status.compliant` | Approved internally | معتمد داخلياً |  |
| `status.needsReview` | Needs revision | إعادة للاستكمال |  |
| `status.nonCompliant` | Rejected | مرفوض |  |
| `status.aiRunning` | AI review running | قيد فحص الذكاء الاصطناعي | // review: Kept "AI" explicit: قيد فحص الذكاء الاصطناعي. |
| `status.withOfficer` | With compliance officer | قيد الدراسة | // review: "With compliance officer" rendered as قيد الدراسة (your term for "under review"). |
| `status.draft` | Draft | مسودة |  |
| `status.pendingApproval` | Pending approval | بانتظار الاعتماد |  |
| `hero.title` | Regulatory assessment for every bank request | الذكاء الاصطناعي يفحص الطلب، والقرار لصاحب الصلاحية. | // review: Your string. Differs in meaning from the English hero ("Regulatory assessment for every bank request"); Arabic is a separate version, so confirm this is intended. Rendered with a kashida on يفحص. |
| `hero.description` | TIBYAN checks outsourcing and new-product requests against the regulations before they reach compliance. Employees fix the flagged gaps. Officers review the cited findings and decide. | ارفع طلبك ومرفقاته، وتحقّق من مطابقته لأنظمة ساما وتعاميمها، مع إسناد كل ملاحظة إلى مصدرها النظامي. | // review: Your string. First visible mention of SAMA on the landing page uses "ساما" directly, while the rule says "البنك المركزي السعودي (ساما)" on first mention. Kept your exact text; decide which wins. |
| `hero.howItWorks` | How it works | آلية العمل |  |
| `logos.title` | Assessed against | يُقيَّم الطلب وفق |  |
| `roles.title` | Two roles. One review. | دوران، ومسار دراسة واحد. | // review: Free rendering of "Two roles. One review." |
| `roles.description` | The employee prepares the request, the AI checks it against the regulations, and the compliance officer makes the call. | يرفع الموظف الطلب، ويفحصه الذكاء الاصطناعي وفق الأنظمة والتعاميم، ويتخذ مسؤول الالتزام القرار بصفته صاحب الصلاحية. |  |
| `roles.step` | Step {step} | الخطوة {step} |  |
| `roles.employee.name` | Bank employee | موظف البنك |  |
| `roles.employee.description` | Submits the request and fixes what the AI flags. | يرفع الطلب ويستكمل النواقص التي يرصدها الذكاء الاصطناعي. |  |
| `roles.employee.f1` | Outsourcing or new-product request form | نموذج طلب إسناد أو منتج جديد |  |
| `roles.employee.f2` | Service type, criticality, hosting location and sub-contractors | نوع الخدمة ومستوى أهميتها وموقع الاستضافة والمقاولون من الباطن | // review: "Criticality" rendered as مستوى الأهمية; your bank may use another internal term. |
| `roles.employee.f3` | Sees each flagged gap with its regulation | يطّلع على كل ملاحظة مع النص النظامي المرتبط بها |  |
| `roles.employee.f4` | Tracks status from draft to decision | يتابع حالة الطلب من المسودة حتى صدور القرار |  |
| `roles.ai.name` | AI review | فحص الذكاء الاصطناعي |  |
| `roles.ai.description` | Checks the request against the regulations. Advisory only. | يفحص الطلب وفق الأنظمة والتعاميم، ومرئياته استرشادية. |  |
| `roles.ai.f1` | Every finding cites its regulation and clause | يستشهد في كل ملاحظة بالنظام والمادة المستند إليها |  |
| `roles.ai.f2` | Gaps link to their source | يربط كل نقص بمصدره النظامي |  |
| `roles.ai.f3` | Sends the request back for revision or on to compliance | يعيد الطلب للاستكمال أو يرفعه إلى مسؤول الالتزام |  |
| `roles.ai.f4` | Never approves or rejects on its own | لا يعتمد الطلب ولا يرفضه |  |
| `roles.officer.name` | Compliance officer | مسؤول الالتزام |  |
| `roles.officer.description` | Reviews the cited findings and decides. | يدرس الملاحظات الموثّقة ويتخذ القرار. |  |
| `roles.officer.f1` | Review queue of incoming requests | قائمة بالطلبات المرفوعة للدراسة |  |
| `roles.officer.f2` | Request name, ID and AI findings on one page | اسم الطلب ورقمه وملاحظات الذكاء الاصطناعي في صفحة واحدة |  |
| `roles.officer.f3` | One decision control per request | قرار واحد لكل طلب |  |
| `roles.officer.f4` | Analytics on volumes and common gap types | مؤشرات لحجم الطلبات وأكثر النواقص تكراراً |  |
| `features.title` | Built for how bank requests are actually reviewed | مصمَّم وفق الإجراءات الفعلية لدراسة الطلبات المصرفية |  |
| `features.preAssessment.title` | AI pre-assessment | فحص أولي بالذكاء الاصطناعي |  |
| `features.preAssessment.description` | Outsourcing and new-product requests are checked against the regulations before they reach compliance. | تُفحص طلبات الإسناد والمنتجات الجديدة وفق الأنظمة والتعاميم قبل رفعها إلى إدارة الالتزام. |  |
| `features.cited.title` | Every finding cited | كل ملاحظة مُسندة إلى مصدرها |  |
| `features.cited.description` | Each gap the AI raises links to the regulation and clause it comes from. No citation, no finding. | يستشهد الذكاء الاصطناعي في كل ملاحظة بالنظام والمادة المستند إليها؛ فلا ملاحظة دون مصدر نظامي. |  |
| `features.fixFlags.title` | Fix flags before submitting | استكمال النواقص قبل الرفع |  |
| `features.fixFlags.description` | Employees see what the AI flagged, correct the request and track its status step by step. | يطّلع الموظف على الملاحظات، ويستكمل النواقص، ويتابع حالة الطلب خطوة بخطوة. |  |
| `features.hosting.title` | Hosting and sub-contractors | الاستضافة والمقاولون من الباطن |  |
| `features.hosting.description` | Requests capture where the provider hosts data and who it sub-contracts to, so the review covers them. | يتضمن الطلب موقع استضافة مقدم الخدمة للبيانات والجهات التي يتعاقد معها من الباطن، لتشملها الدراسة. |  |
| `features.officerDecides.title` | The officer decides | القرار لصاحب الصلاحية |  |
| `features.officerDecides.description` | AI findings are advisory. The compliance officer reviews them and records one decision per request. | ملاحظات الذكاء الاصطناعي استرشادية، والقرار النهائي لمسؤول الالتزام، ويُسجَّل قرار واحد لكل طلب. | // review: Starts with your disclaimer sentence. (I found no separate disclaimer element in the UI yet; tell me where it should appear.) |
| `features.analytics.title` | Officer analytics | مؤشرات لمسؤول الالتزام |  |
| `features.analytics.description` | Requests received versus decided over time, and the gap types that come up most often. | الطلبات الواردة مقارنةً بالطلبات المنجزة عبر الزمن، وأكثر النواقص تكراراً. |  |
| `stats.cited` | of AI findings cite the regulation they come from | من ملاحظات الذكاء الاصطناعي مُسندة إلى مصدرها النظامي |  |
| `stats.aiDecisions` | decisions made by the AI. The officer always decides | قرار يتخذه الذكاء الاصطناعي؛ فالقرار لمسؤول الالتزام | // review: Caption under the number 0. |
| `stats.requestTypes` | request types: outsourcing and new products | أنواع الطلبات: الإسناد والمنتجات الجديدة | // review: Caption under the number 2, written as a label to avoid repeating the number. |
| `stats.roles` | roles: bank employee and compliance officer | الأدوار: موظف البنك ومسؤول الالتزام | // review: Caption under the number 2, written as a label. |
| `faq.title` | Questions and answers | الأسئلة الشائعة |  |
| `faq.what.q` | What is TIBYAN? | ما تبيان؟ |  |
| `faq.what.a` | TIBYAN is an AI regulatory assessment tool for banks. It reviews internal requests, such as outsourcing arrangements and new products, against the applicable regulations before they reach the compliance team. | تبيان أداة للتقييم النظامي بالذكاء الاصطناعي في البنوك، تفحص الطلبات الداخلية، كترتيبات الإسناد والمنتجات الجديدة، وفق الأنظمة واللوائح والتعاميم السارية قبل رفعها إلى إدارة الالتزام. |  |
| `faq.decide.q` | Does the AI approve or reject requests? | هل يعتمد الذكاء الاصطناعي الطلبات أو يرفضها؟ |  |
| `faq.decide.a` | No. The AI is advisory only. It raises findings; the compliance officer reviews them and records the decision. | لا. ملاحظات الذكاء الاصطناعي استرشادية، والقرار النهائي لمسؤول الالتزام بصفته صاحب الصلاحية. |  |
| `faq.source.q` | How do I know where a finding comes from? | كيف أعرف مصدر الملاحظة؟ |  |
| `faq.source.a` | Every finding cites the regulation it is based on, with a link to the source. Gaps carry their source link too, so employees and officers can check the text themselves. | تُسند كل ملاحظة إلى النص النظامي الذي تستند إليه، مع رابط إلى المصدر، وكذلك النواقص؛ ليتحقق الموظف ومسؤول الالتزام من النص بنفسيهما. |  |
| `faq.who.q` | Who uses TIBYAN? | من يستخدم تبيان؟ |  |
| `faq.who.a` | Two roles. Bank employees submit requests, track their status and fix what the AI flags. Compliance officers work through the review queue and decide. Your role comes from your account. | دوران: موظف البنك يرفع الطلبات ويتابعها ويستكمل نواقصها، ومسؤول الالتزام يدرس الطلبات المرفوعة ويتخذ القرار. ويُحدَّد الدور من الحساب الوظيفي. |  |
| `faq.info.q` | What information does a request need? | ما البيانات المطلوبة في الطلب؟ |  |
| `faq.info.a` | The request form asks for the service type, its criticality, where the provider hosts data and which sub-contractors it relies on, so the review covers all of them. | يتضمن نموذج الطلب نوع الخدمة ومستوى أهميتها، وموقع استضافة مقدم الخدمة للبيانات، والجهات المتعاقد معها من الباطن؛ لتشملها الدراسة. |  |
| `cta.title` | Bring your next request to compliance ready | ارفع طلبك القادم مستوفياً متطلبات الالتزام | // review: Free rendering of "Bring your next request to compliance ready". |
| `cta.description` | Questions or a pilot for your bank: {email} | للاستفسار أو لتجربة تبيان في البنك: {email} |  |
| `cta.contact` | Contact us | التواصل معنا |  |
| `footer.tagline` | AI regulatory assessment for bank requests. | تقييم نظامي للطلبات المصرفية بالذكاء الاصطناعي. |  |
| `footer.product` | Product | المنتج |  |
| `footer.company` | Company | الشركة |  |
| `footer.copyright` | © {year} TIBYAN. All rights reserved | © {year} تبيان. جميع الحقوق محفوظة. |  |
| `elements.LogoMark` | Circle and check | دائرة وعلامة صح |  |
| `elements.Favicon32` | Favicon, 32 pixels | أيقونة الموقع، 32 بكسل |  |
| `elements.Favicon16` | Favicon, 16 pixels | أيقونة الموقع، 16 بكسل |  |
| `elements.Request` | Request | طلب |  |
| `elements.Upload` | Upload document | رفع مستند |  |
| `elements.AiCheck` | AI check | فحص الذكاء الاصطناعي |  |
| `elements.Regulation` | Regulation | نص نظامي |  |
| `elements.Gap` | Gap found | نقص مرصود |  |
| `elements.Missing` | Missing information | استكمال النواقص |  |
| `elements.Approved` | Approved | معتمد |  |
| `elements.Revision` | Returned for revision | إعادة للاستكمال |  |
| `elements.Decision` | Officer decision | قرار صاحب الصلاحية |  |
| `elements.Source` | Source link | رابط المصدر النظامي |  |
| `elements.Analytics` | Analytics | تحليلات |  |
| `elements.Notification` | Notification | إشعار |  |
| `elements.CheckPattern` | Check pattern | نقش علامات الصح |  |
| `elements.DataPattern` | Structured data pattern | نقش البيانات المنظّمة |  |
| `elements.Assessment` | Request, finding and source | الطلب والملاحظة والمصدر |  |
| `elements.Submit` | Step 1: employee submits | الخطوة 1: الموظف يرفع الطلب |  |
| `elements.CheckCite` | Step 2: AI checks and cites | الخطوة 2: الذكاء الاصطناعي يفحص ويستشهد |  |
| `elements.Officer` | Step 3: officer decides | الخطوة 3: مسؤول الالتزام يتخذ القرار |  |
| `elements.NoRequests` | No requests yet | لا توجد طلبات بعد |  |
| `elements.NoGaps` | No gaps found | لا نواقص |  |
| `elements.ReviewRunning` | AI review running | قيد فحص الذكاء الاصطناعي |  |
| `elements.Divider` | Section divider | فاصل الأقسام |  |
| `elements.Corner` | Corner accent | زخرفة الزاوية |  |
| `brandPage.metaTitle` | Brand test | اختبار الهوية |  |
| `brandPage.title` | TIBYAN brand test | اختبار هوية تبيان |  |
| `brandPage.intro` | Every element rendered on white (light tone), on plain navy and inside .section-navy (both navy tone). Internal check page, not linked from the site. | كل عنصر معروض على خلفية بيضاء (النمط الفاتح)، وعلى خلفية كحلية، وداخل .section-navy (النمط الكحلي في الحالتين). صفحة فحص داخلية غير مرتبطة بالموقع. |  |
| `brandPage.white` | White | أبيض |  |
| `brandPage.plainNavy` | Plain navy #0F2A47 | كحلي #0F2A47 |  |
| `brandPage.sectionNavy` | .section-navy | .section-navy |  |
| `brandPage.statusBadge` | StatusBadge | شارة الحالة (StatusBadge) |  |
| `brandPage.groups.logo` | Logo | الشعار |  |
| `brandPage.groups.icons` | Icons | الأيقونات |  |
| `brandPage.groups.patterns` | Patterns | النقوش |  |
| `brandPage.groups.heroSteps` | Hero and steps | الواجهة والخطوات |  |
| `brandPage.groups.emptyStates` | Empty states | الحالات الفارغة |  |
| `brandPage.groups.decoration` | Decoration | الزخارف |  |
| `auth.headline` | AI checks the request. People make the decision. | الذكاء الاصطناعي يفحص الطلب، والقرار لصاحب الصلاحية. | // review: Same text as hero.title (it matches the English auth headline). Rendered with a kashida on يفحص from large screens up. |
| `auth.subtext` | Submit banking requests, get them checked against SAMA regulations, and keep every finding traceable to its source. | ارفع طلبك ومرفقاته، وتحقّق من مطابقته لأنظمة ساما وتعاميمها، مع إسناد كل ملاحظة إلى مصدرها النظامي. | // review: Same text as hero.description; same SAMA first-mention question. |
| `auth.railLabel` | How TIBYAN works | آلية عمل تبيان |  |
| `auth.steps.submit` | Employees submit forms and supporting documents | يرفع الموظف الطلب ومرفقاته |  |
| `auth.steps.check` | The AI agent finds gaps and cites the regulation | يرصد الذكاء الاصطناعي النواقص ويستشهد بالنص النظامي |  |
| `auth.steps.officer` | Compliance officers review and decide | يدرس مسؤول الالتزام الطلب ويتخذ القرار |  |
| `auth.stepDone` | (done) | (مكتملة) |  |
| `auth.showPassword` | Show password | إظهار كلمة المرور |  |
| `auth.hidePassword` | Hide password | إخفاء كلمة المرور |  |
| `auth.validation.emailRequired` | Enter your work email | أدخل البريد الإلكتروني الوظيفي |  |
| `auth.validation.emailInvalid` | Enter a valid email address | أدخل بريداً إلكترونياً صحيحاً |  |
| `auth.validation.passwordRequired` | Enter your password | أدخل كلمة المرور |  |
| `auth.signin.metaTitle` | Sign in | تسجيل الدخول |  |
| `auth.signin.title` | Sign in | تسجيل الدخول |  |
| `auth.signin.description` | Use your bank work account. | استخدم حسابك الوظيفي في البنك. |  |
| `auth.signin.email` | Work email | البريد الإلكتروني الوظيفي |  |
| `auth.signin.emailPlaceholder` | name@{domain} | name@{domain} |  |
| `auth.signin.password` | Password | كلمة المرور |  |
| `auth.signin.forgot` | Forgot password? | نسيت كلمة المرور؟ |  |
| `auth.signin.keepSignedIn` | Keep me signed in | تذكّرني | // review: تذكّرني (common UI convention). |
| `auth.signin.submit` | Sign in | تسجيل الدخول |  |
| `auth.signin.submitting` | Signing in… | جارٍ تسجيل الدخول… |  |
| `auth.signin.microsoft` | Sign in with Microsoft | تسجيل الدخول عبر Microsoft |  |
| `auth.signin.newTo` | New to TIBYAN? | ليس لديك حساب في تبيان؟ |  |
| `auth.signin.requestAccess` | Request access | طلب صلاحية |  |
| `auth.signin.invalid` | Email or password is incorrect. | البريد الإلكتروني أو كلمة المرور غير صحيحة. |  |
| `auth.signin.pendingTitle` | Pending approval | بانتظار الاعتماد |  |
| `auth.signin.pendingBody` | Your compliance officer access is waiting for an admin to approve it. You can sign in once it's approved. | طلب صلاحية مسؤول الالتزام قيد الدراسة لدى مدير النظام، ويمكنك تسجيل الدخول بعد اعتماده. | // review: "admin" rendered as مدير النظام. |
| `auth.signin.ssoUnavailable` | Microsoft sign-in isn't connected yet. Use your work email and password for now. | الدخول عبر Microsoft غير مفعّل حالياً، يُرجى استخدام البريد الإلكتروني الوظيفي وكلمة المرور. |  |
| `auth.signin.welcome` | Welcome, {name} | مرحباً، {name} |  |
| `auth.signin.redirecting` | Taking you to your workspace… | جارٍ الانتقال إلى مساحة العمل… |  |
| `auth.register.metaTitle` | Request access | طلب صلاحية |  |
| `auth.register.title` | Request access | طلب صلاحية |  |
| `auth.register.description` | Your request is reviewed before access is granted. | يُدرس طلبك قبل منح الصلاحية. |  |
| `auth.register.stepOf` | Step {step} of {total} | الخطوة {step} من {total} |  |
| `auth.register.roleHeading` | Your role | الدور المطلوب |  |
| `auth.register.detailsHeading` | Your details | البيانات الوظيفية |  |
| `auth.register.roleLabel` | Role you are requesting | الدور المطلوب |  |
| `auth.register.employeeTitle` | Bank employee | موظف البنك |  |
| `auth.register.employeeDescription` | Submit and track requests | رفع الطلبات ومتابعتها |  |
| `auth.register.officerTitle` | Compliance officer | مسؤول الالتزام |  |
| `auth.register.officerDescription` | Review findings and decide | دراسة الملاحظات واتخاذ القرار |  |
| `auth.register.officerNote` | Officer access needs admin approval. | تتطلب صلاحية مسؤول الالتزام اعتماد مدير النظام. | // review: "admin" rendered as مدير النظام. |
| `auth.register.continue` | Continue | متابعة |  |
| `auth.register.back` | Back | رجوع |  |
| `auth.register.submit` | Submit request | رفع الطلب |  |
| `auth.register.submitting` | Submitting… | جارٍ رفع الطلب… |  |
| `auth.register.fullName` | Full name | الاسم الكامل |  |
| `auth.register.email` | Work email | البريد الإلكتروني الوظيفي |  |
| `auth.register.emailHint` | Use your <ltr>{domains}</ltr> address. | استخدم بريدك الوظيفي ضمن النطاق <ltr>{domains}</ltr>. | // review: Rephrased with ضمن النطاق to avoid "بـ" (a tatweel character) in stored text. |
| `auth.register.department` | Department | الإدارة |  |
| `auth.register.departmentPlaceholder` | Select | اختر الإدارة |  |
| `auth.register.departments.retail` | Retail Banking | مصرفية الأفراد | // review: Department names: confirm the bank's official Arabic names. |
| `auth.register.departments.operations` | Operations | العمليات |  |
| `auth.register.departments.corporate` | Corporate Banking | مصرفية الشركات | // review: Department names: confirm the bank's official Arabic names. |
| `auth.register.departments.digital` | Digital Banking | المصرفية الرقمية | // review: Department names: confirm the bank's official Arabic names. |
| `auth.register.departments.other` | Other | أخرى |  |
| `auth.register.employeeId` | Employee ID | الرقم الوظيفي |  |
| `auth.register.password` | Password | كلمة المرور |  |
| `auth.register.passwordHint` | Use at least 8 characters, with a number, a capital letter and a symbol. | استخدم 8 أحرف على الأقل، تتضمن رقماً وحرفاً كبيراً ورمزاً. |  |
| `auth.register.rules.length` | 8+ characters | 8 أحرف أو أكثر |  |
| `auth.register.rules.number` | A number | رقم |  |
| `auth.register.rules.capital` | A capital letter | حرف كبير | // review: "Capital letter" refers to Latin capitals. |
| `auth.register.rules.symbol` | A symbol | رمز |  |
| `auth.register.ruleMet` | (met) | (مستوفى) |  |
| `auth.register.ruleNotMet` | (not met) | (غير مستوفى) |  |
| `auth.register.confirmPassword` | Confirm password | تأكيد كلمة المرور |  |
| `auth.register.acknowledge` | I understand that AI findings are advisory and decisions stay with compliance officers. | أُقرّ بأن ملاحظات الذكاء الاصطناعي استرشادية، وأن القرار النهائي لمسؤول الالتزام. | // review: Checkbox version of your disclaimer, in the first person (أُقرّ). |
| `auth.register.failed` | We couldn't send your request. Please try again. | تعذّر رفع الطلب، يُرجى المحاولة مرة أخرى. |  |
| `auth.register.haveAccess` | Already have access? | لديك حساب وظيفي في تبيان؟ |  |
| `auth.register.errors.role` | Choose the role you're requesting | اختر الدور الذي تطلبه |  |
| `auth.register.errors.fullName` | Enter your full name | أدخل اسمك الكامل |  |
| `auth.register.errors.emailDomain` | Use your bank work email | استخدم بريدك الوظيفي في البنك |  |
| `auth.register.errors.department` | Choose your department | اختر إدارتك |  |
| `auth.register.errors.employeeIdRequired` | Enter your employee ID | أدخل رقمك الوظيفي |  |
| `auth.register.errors.employeeIdFormat` | Use 3 to 20 letters, numbers or dashes | استخدم من 3 إلى 20 حرفاً لاتينياً أو رقماً أو شرطة | // review: Says "Latin letters" because IDs only accept A-Z. |
| `auth.register.errors.passwordLength` | Use at least 8 characters | استخدم 8 أحرف على الأقل |  |
| `auth.register.errors.passwordNumber` | Add a number | أضف رقماً |  |
| `auth.register.errors.passwordCapital` | Add a capital letter | أضف حرفاً كبيراً |  |
| `auth.register.errors.passwordSymbol` | Add a symbol | أضف رمزاً |  |
| `auth.register.errors.confirmRequired` | Confirm your password | أكّد كلمة المرور |  |
| `auth.register.errors.mismatch` | Passwords don't match | كلمتا المرور غير متطابقتين |  |
| `auth.register.errors.acknowledge` | Confirm that you understand to submit your request | يلزم الإقرار لرفع الطلب |  |
| `auth.submitted.metaTitle` | Request submitted | تم رفع الطلب |  |
| `auth.submitted.genericTitle` | Request submitted | تم رفع الطلب |  |
| `auth.submitted.genericDescription` | If you requested access, check your work email for the next step. | إن كنت قد رفعت طلب صلاحية، فتحقّق من بريدك الوظيفي لمعرفة الإجراء التالي. |  |
| `auth.submitted.employeeTitle` | Check your email | تحقّق من بريدك الإلكتروني |  |
| `auth.submitted.employeeBody` | We sent a verification link to <email>{address}</email>. Open it to activate your employee account. | أرسلنا رابط التحقق إلى <email>{address}</email>. افتحه لتفعيل حسابك الوظيفي. |  |
| `auth.submitted.resend` | Resend email | إعادة إرسال الرابط |  |
| `auth.submitted.resendIn` | Resend email in {seconds}s | إعادة الإرسال بعد {seconds} ث | // review: Uses "ث" as the abbreviation for seconds. |
| `auth.submitted.sending` | Sending… | جارٍ الإرسال… |  |
| `auth.submitted.resent` | Email sent again. | أُعيد إرسال الرابط. |  |
| `auth.submitted.spam` | Can't find it? Check your spam folder. | لم تجده؟ تحقّق من مجلد الرسائل غير المرغوب فيها. |  |
| `auth.submitted.officerTitle` | Request sent for approval | رُفع طلبك للاعتماد |  |
| `auth.submitted.officerDescription` | Compliance officer access is granted by an admin, not automatically. | يمنح مدير النظام صلاحية مسؤول الالتزام، ولا تُمنح تلقائياً. |  |
| `auth.submitted.officerStep1` | An admin reviews your compliance officer request. | يدرس مدير النظام طلب صلاحية مسؤول الالتزام. |  |
| `auth.submitted.officerStep2` | We email <email>{address}</email> when it's approved, or if we need more information. | نُشعرك على <email>{address}</email> عند اعتماد الطلب، أو عند الحاجة إلى استكمال النواقص. |  |
| `auth.submitted.officerStep3` | Until then, you can't sign in as a compliance officer. | لا يمكنك تسجيل الدخول بصفة مسؤول التزام قبل اعتماد الطلب. |  |
| `auth.forgot.metaTitle` | Reset password | إعادة تعيين كلمة المرور |  |
| `auth.forgot.title` | Reset your password | إعادة تعيين كلمة المرور |  |
| `auth.forgot.description` | Enter your work email and we'll send you a reset link. | أدخل بريدك الوظيفي، وسنرسل إليك رابط إعادة التعيين. |  |
| `auth.forgot.email` | Work email | البريد الإلكتروني الوظيفي |  |
| `auth.forgot.submit` | Send reset link | إرسال الرابط |  |
| `auth.forgot.submitting` | Sending… | جارٍ الإرسال… |  |
| `auth.forgot.successTitle` | Check your email | تحقّق من بريدك الإلكتروني |  |
| `auth.forgot.successBody` | If an account exists for <email>{address}</email>, a reset link is on its way. It may take a few minutes. | إذا كان البريد <email>{address}</email> مرتبطاً بحساب وظيفي، فسيصلك رابط إعادة التعيين خلال دقائق. |  |
