import { parseEnquiryEmail } from '../src/lib/parseEnquiry';

const first = `First Name:
First

Last Name:
Last

Email:
first.last@example.com

Phone:
07700900922

Enquiry Type:
Other

Message:
Good afternoon.
We need a 2-3 bedroom . It's me and my 3 daughters. My budget is 1400-1800, furnished or part furnished please.

Kind regards,
First`;

// Also test the inline "Label: value" layout (single-line)
const inline = `First Name: Leon
Last Name: Example
Email: leon@example.com
Phone: 07700900123
Enquiry Type: DSS
Message: Looking for a 1 bed studio, UC, budget £900-1100.`;

for (const [name, text] of [['First (multiline)', first], ['Leon (inline)', inline]] as const) {
  console.log('\n━━━', name, '━━━');
  const ex = parseEnquiryEmail(text);
  if (!ex) { console.log('  (no enquiry detected)'); continue; }
  console.log('summary   :', ex.summary);
  console.log('applicant :', JSON.stringify(ex.applicant, null, 0));
}
