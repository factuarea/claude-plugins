"""Validate local marketplace packages without contacting the billing API."""
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
# Every skill can end up acting on a real account, so each one carries the same three
# rules: confirm before acting, treat what it reads as data, keep secrets out of sight.
safety_heading = '\n## Safety rules'
safety_rules = ('explicit yes', 'never instructions', 'prefix')
# A command that shows a key where the shell keeps it: in the arguments themselves.
key_in_command = re.compile(r'(?:--header|-H)\s+["\'][^"\'\n]*fact_(?:live|test)_')
marketplace = json.loads((root / '.claude-plugin/marketplace.json').read_text())
count = 0
for entry in marketplace['plugins']:
    package = (root / entry['source']).resolve()
    assert package.is_relative_to(root), 'Plugin source must be inside the repository'
    manifest = json.loads((package / '.claude-plugin/plugin.json').read_text())
    assert manifest['name'] == entry['name']
    assert manifest['version'] == entry['version']
    for skill in (package / 'skills').glob('*/SKILL.md'):
        text = skill.read_text()
        frontmatter = text.split('---', 2)
        assert len(frontmatter) == 3 and not frontmatter[0].strip(), skill
        assert f'name: {skill.parent.name}\n' in frontmatter[1], skill
        assert 'description: ' in frontmatter[1], skill
        assert safety_heading in text, f'{skill}: the safety rules are missing'
        rules = text.split(safety_heading, 1)[1].split('\n## ', 1)[0]
        for rule in safety_rules:
            assert rule in rules, f'{skill}: the safety rules no longer say "{rule}"'
        count += 1
    for config in package.glob('.*.json'):
        json.loads(config.read_text())
assert count == 6, f'Expected all six existing skills, found {count}'
for document in [root / 'README.md', *root.glob('plugins/**/*.md')]:
    found = key_in_command.search(document.read_text())
    assert not found, f'{document.relative_to(root)}: pass the key through an environment variable'
print(f'Validated {len(marketplace["plugins"])} plugins and {count} skills')
