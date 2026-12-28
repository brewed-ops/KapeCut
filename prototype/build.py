import base64
F='../../src/renderer/styles/fonts/'
b=lambda f:base64.b64encode(open(F+f,'rb').read()).decode()
css=''.join(f"@font-face{{font-family:'{n}';src:url(data:font/woff2;base64,{b(f)}) format('woff2');font-weight:{w}}}\n" for n,f,w in [('Archivo Black','archivo-black-latin.woff2','400'),('Geist','geist-latin.woff2','100 900'),('Geist Mono','geist-mono-latin.woff2','100 900')])
s=open('editor.src.html').read().replace('/*FONTS*/',css).replace('/*ICONS*/',open('icons.json').read())
open('editor.html','w').write(s);print(len(s)//1024,'KB')
