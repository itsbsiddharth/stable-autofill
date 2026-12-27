"""Make a clean distribution from an allowlist. Never package a personalized seed."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parent.parent
version = json.loads((root/'extension/manifest.json').read_text(encoding='utf8'))['version']
if version != json.loads((root/'package.json').read_text(encoding='utf8'))['version'] or not all(part.isdecimal() for part in version.split('.')):
    raise SystemExit("Check package and extension versions")
dest = root/f'Stable-Autofill-{version}.zip' 
if json.loads((root/'extension/seed.json').read_text()) != {}:
    raise SystemExit("Refusing to package an initialized profile")
files = ['README.md', 'package.json', 'package-lock.json', 'Try Stable Autofill.html', 'docs/guide.md','docs/agent.md','docs/coverage.md','docs/simplify.md','docs/testing.md',
         'docs/images/inline.png','docs/images/my-facts.png','docs/images/practice.png', 'docs/images/settings.png', 'native/host.py', 'native/README.md',
         'native/register.ps1','native/uninstall.ps1','native/answers.schema.json','tools/workday-agent.ps1','tools/demo.mjs','tools/package.py',
         'tests/agent-context.ps1','tests/agent-verification.ps1','tests/agent-fresh.ps1','tests/agent-status.ps1','tools/agent-status.ps1','tests/fixtures/LICENSE']
for pattern in ['extension/*.js','extension/*.css','extension/*.html','extension/icons/*.png','extension/manifest.json',
                'extension/seed.json','tests/*.mjs','tests/*.py','tests/fixtures/*.html']:
    files.extend(str(p.relative_to(root).as_posix()) for p in sorted(root.glob(pattern)))
with ZipFile(dest,'w',compression=ZIP_DEFLATED) as z:
    for name in files:
        path=root/name
        if path.is_symlink() or not path.is_file(): raise SystemExit("Unexpected file "+name)
        z.write(path,'Stable Autofill/'+name)
with ZipFile(dest) as z:
    assert z.testzip() is None
    assert json.loads(z.read('Stable Autofill/extension/seed.json')) == {}
    assert all(not name.lower().endswith(('.cmd','.pdf','.tex')) for name in z.namelist())
print('Verified',len(files),'files and empty seed in',dest.name)

