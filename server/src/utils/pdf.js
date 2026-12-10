function escapePdfText(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

/**
 * Generates a clean, valid single-page PDF 1.4 buffer for a fee payment receipt.
 * Avoids external dependencies while ensuring full PDF reader compatibility.
 */
export function generateReceiptPdf({
  academyName = 'RX Cricket Academy',
  receiptNumber,
  playerName,
  guardianName,
  phone,
  packageName,
  amount,
  billedAmount,
  paidAmount,
  dueAmount,
  method,
  reference,
  paidAt,
  status,
}) {
  const formattedDate = paidAt
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(paidAt)) + ' IST'
    : 'N/A';

  const lines = [
    { text: academyName.toUpperCase(), size: 18, bold: true },
    { text: 'OFFICIAL FEE PAYMENT RECEIPT', size: 12, bold: true },
    { text: '----------------------------------------------------------------------', size: 10 },
    { text: `Receipt Number : ${receiptNumber}`, size: 11, bold: true },
    { text: `Payment Date   : ${formattedDate}`, size: 11 },
    { text: `Status         : ${status || 'RECORDED'}`, size: 11 },
    { text: '----------------------------------------------------------------------', size: 10 },
    { text: `Player Name    : ${playerName || 'N/A'}`, size: 11 },
    ...(guardianName ? [{ text: `Guardian       : ${guardianName}`, size: 11 }] : []),
    ...(phone ? [{ text: `Contact Phone  : ${phone}`, size: 11 }] : []),
    { text: `Package        : ${packageName || 'N/A'}`, size: 11 },
    { text: '----------------------------------------------------------------------', size: 10 },
    { text: `Payment Method : ${method || 'N/A'}`, size: 11 },
    { text: `Reference / Txn: ${reference || 'Not provided'}`, size: 11 },
    { text: `Amount Paid    : INR ${Number(amount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, size: 12, bold: true },
    { text: '----------------------------------------------------------------------', size: 10 },
    { text: `Total Billed   : INR ${Number(billedAmount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, size: 10 },
    { text: `Total Paid     : INR ${Number(paidAmount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, size: 10 },
    { text: `Balance Due    : INR ${Number(dueAmount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, size: 10, bold: true },
    { text: '----------------------------------------------------------------------', size: 10 },
    { text: 'Thank you for training with RX Cricket Academy.', size: 10 },
    { text: 'This is a computer-generated receipt.', size: 9 },
  ];

  const ops = ['BT'];
  let y = 760;
  for (const line of lines) {
    const font = line.bold ? '/F2' : '/F1';
    ops.push(`${font} ${line.size} Tf`);
    ops.push(`1 0 0 1 54 ${y} Tm`);
    ops.push(`(${escapePdfText(line.text)}) Tj`);
    y -= line.size >= 16 ? 26 : 19;
  }
  ops.push('ET');
  const streamContent = ops.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
