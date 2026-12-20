// What the regulations ask an outsourcing contract to cover.

export interface Topic {
  id: string;
  name: { ar: string; en: string };
  /** Told to the model when it looks for clauses */
  covers: string;
  /** Finds the rules on it, in the regulations' own words */
  query: string;
}

const topic = (
  id: string,
  ar: string,
  en: string,
  covers: string,
  query: string,
): Topic => ({ id, name: { ar, en }, covers, query });

export const TOPICS: Topic[] = [
  topic(
    "subcontracting",
    "التعاقد من الباطن",
    "Subcontracting",
    "subcontractors, sub-processors and other third parties the provider may use, and assigning the contract to someone else",
    "التعاقد من الباطن في عقد إسناد المهام إلى طرف ثالث وموافقة البنك",
  ),
  topic(
    "data_location",
    "مكان البيانات",
    "Where data is kept",
    "the country or region where data or services are hosted, stored, accessed from or transferred to",
    "نقل البيانات أو استضافتها خارج المملكة والحوسبة السحابية",
  ),
  topic(
    "audit_and_access",
    "التدقيق والاطلاع",
    "Audit and access",
    "audits, inspections, and access to records, documents and reports, for the bank, its auditors or the regulator",
    "حق البنك والبنك المركزي والمراجعين في الوصول إلى الوثائق والسجلات لدى الطرف الثالث",
  ),
  topic(
    "confidentiality",
    "سرية البيانات وحمايتها",
    "Confidentiality and data protection",
    "confidentiality, security and protection of customer and personal data, and what the provider may use it for",
    "سرية بيانات العملاء وأمنها عند إسناد المهام إلى طرف ثالث",
  ),
  topic(
    "incident_reporting",
    "الإبلاغ عن الحوادث",
    "Incident reporting",
    "telling the customer about a breach, incident, weakness or problem, and how fast",
    "التزام الطرف الثالث بإبلاغ البنك عن الحوادث ونقاط الضعف وآليات التصعيد",
  ),
  topic(
    "termination",
    "إنهاء العقد",
    "Termination",
    "ending or renewing the contract, notice periods, and returning or deleting data afterwards",
    "أحكام إنهاء العقد والإلغاء والانسحاب المبكر واسترداد البيانات",
  ),
  topic(
    "continuity",
    "استمرارية الأعمال",
    "Business continuity",
    "business continuity, backup, disaster recovery",
    "خطط استمرارية الأعمال والطوارئ في عقد إسناد المهام",
  ),
  topic(
    "service_levels",
    "مستويات الخدمة",
    "Service levels",
    "service levels, performance, response times, availability, support",
    "مستويات الخدمة ومتطلبات الأداء في عقد الطرف الثالث",
  ),
  topic(
    "liability",
    "المسؤولية والتعويض",
    "Liability and indemnity",
    "liability and its limits, indemnity, insurance",
    "المسؤولية والتعويض في عقد إسناد المهام",
  ),
  topic(
    "legal_compliance",
    "الالتزام بالأنظمة وتسوية النزاعات",
    "Compliance and disputes",
    "complying with laws and regulations, governing law, settling disputes",
    "الالتزام بالمتطلبات التنظيمية والنظامية وآليات تسوية النزاعات في العقد",
  ),
];
