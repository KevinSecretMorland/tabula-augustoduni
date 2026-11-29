const panel=window.opener?.tabulaDetachedDialogs?.get(new URLSearchParams(location.search).get('id'));
if(panel){document.title=panel.title;panel.attach(window);}else{document.body.textContent='La fenêtre principale doit rester ouverte.';}
