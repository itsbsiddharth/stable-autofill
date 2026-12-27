(() => {
  const pdf='BT /F1 16 Tf 40 720 Td (Sample resume - practice only) Tj ET';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+pdf.length+' >>\nstream\n'+pdf+'\nendstream'];
  let body='%PDF-1.4\n',xref='xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((obj,i)=>{xref+=String(body.length).padStart(10,'0')+' 00000 n \n';body+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
  body+=xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+body.length+'\n%%EOF';
  globalThis.practice={
    profile:{first:'Sam',last:'Rivera',full:'Sam Rivera',email:'sam@example.org',country:'India',phone:'2025550138',linkedin:'https://example.org/sam',gradYear:'2026',school:'Example University'},
    resumes:[{id:'software',label:'Software',name:'Sam-Rivera-Software.pdf',data:btoa(body),text:'Software engineer, Python APIs, unit testing and developer tools.'}],
    stories:[{id:'P1',title:'Developer tools',tags:['Python','software','impact','proud','project'],text:'I built a Python tool that checks a release against its API contract. It caught a changed response field before we deployed, so I added that case to the test suite.'}],
    prefs:{provider:'local',quick:false,attach:true,disabled:[],context:'selected',log:false},memory:[],queue:[]
  };
  document.getElementById('reset').onclick=()=>location.reload();
  document.querySelector('form').onsubmit=e=>e.preventDefault();
  document.getElementById('practice').src='panel.html?demo';
})();
