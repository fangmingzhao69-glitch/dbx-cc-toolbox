// Local vector pages, with no fonts or external resources.
export function samplePrintPdf(pageCount = 2) {
  const vector = '0.2 0.4 0.8 rg\n12 10 126 48 re f\n';
  const stream = 3 + pageCount;
  const pages = Array.from({ length: pageCount }, (_, index) => index + 3);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + pages.map(id => id + ' 0 R').join(' ') + '] /Count ' + pageCount + ' >>',
    ...pages.map(() => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 150 70] /Resources << >> /Contents ' + stream + ' 0 R >>'),
    '<< /Length ' + vector.length + ' >>\nstream\n' + vector + 'endstream',
  ];
  let source = '%PDF-1.4\n';
  const offsets = [];
  for (const [i, object] of objects.entries()) {
    offsets.push(source.length);
    source += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const xref = source.length;
  source += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' +
    offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  source += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(source);
}
