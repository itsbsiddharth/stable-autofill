// Compile the same panel and field engine to a no-install, offline practice page.
import fs from 'node:fs';
const read=name=>fs.readFileSync('extension/'+name,'utf8');
fs.writeFileSync('extension/float.html',read('panel.html'));
const inline=(html,scripts)=>html.replace(/<script[^>]*><\/script>/g,'')
  .replace(/<link rel="stylesheet" href="([^"]+)">/,(_,css)=>'<style>'+read(css)+'</style>')
  .replace('</body>',()=>'<script>'+scripts.replace(/<\/script>/ig,'<\\/script>')+'</script></body>');
const stub='window.chrome={storage:{local:{}}};window.SA={ready:async()=>{},open:()=>{}};';
const panel=inline(read('panel.html'),stub+['rules.js','education.js','portal.js','facts.js','studio.js','suggest.js','writing.js','pay.js','progress.js','panel.js'].map(read).join('\n')
  .replace("location.search==='?demo'&&parent!==window","parent!==window"))
  .replace('icons/48.png','data:image/png;base64,'+fs.readFileSync('extension/icons/48.png').toString('base64'))
  .replace('<button id="settings"','<button hidden id="settings"')
  .replace('<button id="queue"','<button hidden id="queue"')
  .replace('<button id="provider"','<button hidden id="provider"')
  .replace('<button id="preview"','<button hidden id="preview"')
  .replace('<button id="saveJob"','<button hidden id="saveJob"');
const demo=inline(read('demo.html'),[read('rules.js'),read('education.js'),read('form.js'),read('demo.js').replace(".src='panel.html?demo'",()=>'.srcdoc='+JSON.stringify(panel))].join('\n'));
fs.writeFileSync('Try Stable Autofill.html',demo);

