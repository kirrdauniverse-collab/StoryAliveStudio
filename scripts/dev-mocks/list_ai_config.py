import json

d = json.load(open('/home/z/my-project/storyalive/config/ai_config.json'))
out = []

def walk(o, p=''):
    if isinstance(o, dict):
        for k, v in o.items():
            walk(v, p + '/' + k)
    else:
        s = str(o)
        if any(x in p.lower() for x in ['key', 'token', 'secret']):
            s = '<MASKED>'
        out.append(p + ' = ' + s[:70])

walk(d)
with open('/tmp/aiconf_keys.txt', 'w') as f:
    f.write('\n'.join(out))
print('sorok:', len(out))
