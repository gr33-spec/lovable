"""Fabrique les 30 devis (PDF) et les 40 scénarios du banc de recette. python3 fabriquer.py (depuis ce dossier)."""
import json, math, os, random, subprocess, tempfile
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
from donnees import DEVIS, DICTEES, ENTREPRISES, REPONSES_COMMUNES, SAIT

ICI = os.path.dirname(os.path.abspath(__file__))
FONTS = "/usr/share/fonts/truetype"
pdfmetrics.registerFont(TTFont("Sans", f"{FONTS}/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("SansB", f"{FONTS}/dejavu/DejaVuSans-Bold.ttf"))
os.makedirs(f"{ICI}/devis", exist_ok=True)
os.makedirs(f"{ICI}/scenarios", exist_ok=True)


def euros(x):
    return f"{x:,.2f} €".replace(",", " ").replace(".", ",")


def qte(q):
    return str(q).replace(".", ",")


def pdf_propre(d, chemin, n):
    nom, adr, tel = ENTREPRISES[n % len(ENTREPRISES)]
    c = canvas.Canvas(chemin, pagesize=A4)
    W, H = A4
    c.setFont("SansB", 15); c.drawString(40, H - 50, nom)
    c.setFont("Sans", 9); c.drawString(40, H - 64, adr); c.drawString(40, H - 76, f"Tél. {tel} · SIRET 000 000 000 00000")
    c.setFont("SansB", 13); c.drawString(360, H - 50, f"DEVIS N° {d['id']}-2026")
    c.setFont("Sans", 9); c.drawString(360, H - 64, "Date : 10/12/2026 · Validité 1 mois")
    c.drawString(360, H - 90, d["client"]); c.drawString(360, H - 102, f"Chantier : {d['cp']} {d['commune']}")
    c.setFont("SansB", 10); c.drawString(40, H - 130, f"Objet : {d['objet']}")
    y = H - 160
    c.setFillGray(0.92); c.rect(36, y - 4, W - 72, 16, fill=1, stroke=0); c.setFillGray(0)
    c.setFont("SansB", 9)
    for x, t in [(40, "Désignation"), (370, "Qté"), (410, "U"), (450, "P.U. HT"), (510, "Total HT")]:
        c.drawString(x, y, t)
    y -= 20; total = 0
    c.setFont("Sans", 9)
    for des, q, u, pu in d["lignes"]:
        mots, ligne, rangs = des.split(), "", []
        for m in mots:
            if pdfmetrics.stringWidth(ligne + " " + m, "Sans", 9) > 320:
                rangs.append(ligne); ligne = m
            else:
                ligne = (ligne + " " + m).strip()
        rangs.append(ligne)
        c.drawString(40, y, rangs[0]); c.drawString(370, y, qte(q)); c.drawString(410, y, u)
        c.drawRightString(500, y, euros(pu)); c.drawRightString(W - 40, y, euros(q * pu)); total += q * pu
        for r in rangs[1:]:
            y -= 12; c.drawString(40, y, r)
        y -= 18
    y -= 10; c.setFont("SansB", 10)
    c.drawRightString(W - 40, y, f"Total HT : {euros(total)}"); y -= 14
    c.drawRightString(W - 40, y, f"TVA 10 % : {euros(total * 0.1)}"); y -= 14
    c.drawRightString(W - 40, y, f"Total TTC : {euros(total * 1.1)}")
    c.setFont("Sans", 8); c.drawString(40, 60, "Bon pour accord, date et signature du client :")
    c.save()


def raster(pdf, dpi):
    d = tempfile.mkdtemp()
    subprocess.run(["pdftoppm", "-r", str(dpi), "-png", "-singlefile", pdf, f"{d}/p"], check=True)
    return Image.open(f"{d}/p.png").convert("RGB")


def vers_pdf(img, chemin, qualite=70):
    img.save(chemin, "PDF", resolution=150, quality=qualite)


def scan(d, chemin, n, rnd):
    tmp = chemin + ".tmp.pdf"; pdf_propre(d, tmp, n)
    img = raster(tmp, 150).convert("L"); os.remove(tmp)
    img = img.rotate(rnd.uniform(-1.4, 1.4), resample=Image.BICUBIC, expand=False, fillcolor=255)
    px = img.load(); w, h = img.size
    for _ in range(w * h // 60):  # poussière
        x, y = rnd.randrange(w), rnd.randrange(h); px[x, y] = rnd.randrange(60, 200)
    img = img.filter(ImageFilter.GaussianBlur(0.6)).point(lambda v: 30 + v * 0.85)
    vers_pdf(img.convert("RGB"), chemin, 55)


def photo(d, chemin, n, rnd):
    tmp = chemin + ".tmp.pdf"; pdf_propre(d, tmp, n)
    page = raster(tmp, 130); os.remove(tmp)
    w, h = page.size
    fond = Image.new("RGB", (int(w * 1.25), int(h * 1.18)), (96, 78, 60))  # la table
    page = page.rotate(rnd.uniform(4, 8) * rnd.choice([-1, 1]), resample=Image.BICUBIC, expand=True, fillcolor=(96, 78, 60))
    fond.paste(page, ((fond.width - page.width) // 2, (fond.height - page.height) // 2))
    # perspective (le téléphone tenu de biais) et ombre de la main
    W, H = fond.size; k = rnd.uniform(0.04, 0.08)
    fond = fond.transform((W, H), Image.QUAD, (W * k, 0, 0, H, W, H, W * (1 - k * 0.4), 0), Image.BICUBIC)
    ombre = Image.new("L", (W, H), 0); dr = ImageDraw.Draw(ombre)
    dr.ellipse((W * 0.55, H * 0.6, W * 1.3, H * 1.4), fill=110)
    fond = Image.composite(Image.new("RGB", (W, H), (0, 0, 0)), fond, ombre.filter(ImageFilter.GaussianBlur(80)))
    vers_pdf(fond.filter(ImageFilter.GaussianBlur(0.8)), chemin, 60)


def manuscrit(d, chemin, n, rnd):
    W, H = 1240, 1754
    img = Image.new("RGB", (W, H), (250, 248, 240)); dr = ImageDraw.Draw(img)
    for y in range(160, H, 46):
        dr.line((0, y, W, y), fill=(190, 205, 230), width=1)
    dr.line((110, 0, 110, H), fill=(230, 160, 160), width=2)
    polices = [f"{FONTS}/freefont/FreeSerifItalic.ttf", f"{FONTS}/liberation/LiberationSerif-Italic.ttf", f"{FONTS}/crosextra/Caladea-Italic.ttf"]
    encre = (25, 45, 120)

    def ecrire(x, y, texte, taille=30):
        for ch in texte:
            f = ImageFont.truetype(rnd.choice(polices), int(taille * rnd.uniform(0.92, 1.1)))
            calque = Image.new("RGBA", (taille * 2, taille * 2), (0, 0, 0, 0))
            ImageDraw.Draw(calque).text((taille // 2, taille // 3), ch, font=f, fill=encre + (255,))
            calque = calque.rotate(rnd.uniform(-9, 9), resample=Image.BICUBIC)
            img.paste(calque, (int(x - taille // 2), int(y + rnd.uniform(-3, 3) - taille // 3)), calque)
            x += f.getlength(ch) * rnd.uniform(0.95, 1.08)
        return x

    nom = ENTREPRISES[n % len(ENTREPRISES)][0]
    ecrire(130, 60, f"{nom} — Devis {d['id']}", 34)
    ecrire(130, 112, f"{d['client']} · chantier {d['commune']} ({d['cp']})", 28)
    y = 178
    ecrire(130, y, d["objet"], 30); y += 60
    for des, q, u, pu in d["lignes"]:
        x = ecrire(130, y, f"- {des}", 28)
        ecrire(max(x + 20, 860), y, f"{qte(q)} {u}   {int(pu * q)} €", 28)
        y += 56
    ecrire(700, y + 30, f"Total HT {int(sum(q * pu for _, q, _, pu in d['lignes']))} €", 30)
    img = img.rotate(rnd.uniform(-1.5, 1.5), resample=Image.BICUBIC, fillcolor=(250, 248, 240))
    vers_pdf(img.filter(ImageFilter.GaussianBlur(0.5)), chemin, 65)


rnd = random.Random(20261212)
FAIRE = {"propre": lambda d, c, n, r: pdf_propre(d, c, n), "scan": scan, "photo": photo, "manuscrit": manuscrit}
for n, d in enumerate(DEVIS):
    chemin = f"{ICI}/devis/{d['id']}.pdf"
    FAIRE[d["format"]](d, chemin, n, rnd)
    sc = {"id": d["id"], "pdf": f"../devis/{d['id']}.pdf", "commune": d["commune"], "phrases": [],
          "reponses": [{"si": "commune", "valeur": d["commune"]}, *[{"si": k, "valeur": v} for k, v in SAIT.get(d["id"], {}).items()], *REPONSES_COMMUNES]}
    json.dump(sc, open(f"{ICI}/scenarios/{d['id']}.json", "w"), ensure_ascii=False)
for d in DICTEES:
    sc = {"id": d["id"], "commune": d["commune"], "phrases": [{"texte": d["texte"]}],
          "reponses": [{"si": "commune", "valeur": d["commune"]}, *[{"si": k, "valeur": v} for k, v in SAIT.get(d["id"], {}).items()], *REPONSES_COMMUNES]}
    json.dump(sc, open(f"{ICI}/scenarios/{d['id']}.json", "w"), ensure_ascii=False)
json.dump({d["id"]: {k: d[k] for k in ("type", "attendu", "format")} for d in DEVIS} | {d["id"]: {"type": d["type"], "attendu": d["attendu"], "format": "dictée"} for d in DICTEES},
          open(f"{ICI}/attendus.json", "w"), ensure_ascii=False, indent=1)
print("fait")
