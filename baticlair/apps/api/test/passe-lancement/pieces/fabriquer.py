"""Fabrique les pièces jointes du banc (passe 2) : deux devis PDF et une photo de notes, tous inventés (aucun document de
client, aucun nom de personne). python3 fabriquer.py (depuis ce dossier)."""
import os
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from PIL import Image, ImageDraw, ImageFont

ICI = os.path.dirname(os.path.abspath(__file__))
FONTS = "/usr/share/fonts/truetype/dejavu"
pdfmetrics.registerFont(TTFont("Sans", f"{FONTS}/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("SansB", f"{FONTS}/DejaVuSans-Bold.ttf"))

DEVIS = {
    # A04 : un devis d'ardoise déposé, puis corrigé dans la discussion.
    "devis-ardoise": ("22220 Tréguier", "Couverture en ardoise", [
        ("Liteaux sapin 18x38", 60, "m²", 6.0),
        ("Fourniture et pose ardoises naturelles Espagne 1er choix 32x22, pose au crochet inox", 60, "m²", 72.0),
        ("Gouttière zinc demi-ronde dév. 25", 8, "ml", 45.0),
    ]),
    # A07 : la zinguerie oubliée, ajoutée le lendemain par un devis.
    "devis-zinguerie": ("22300 Lannion", "Zinguerie", [
        ("Gouttière zinc demi-ronde dév. 25", 14, "ml", 45.0),
        ("Descente zinc Ø80, hauteur 3 m", 1, "U", 160.0),
    ]),
    # L12 : deux fenêtres de toit, ajoutées en fin de discussion.
    "devis-velux": ("22500 Paimpol", "Fenêtres de toit", [
        ("Fenêtre de toit VELUX GGL MK04", 2, "U", 420.0),
        ("Raccord ardoise EDL MK04", 2, "U", 95.0),
    ]),
}


def euros(x):
    return f"{x:,.2f} €".replace(",", " ").replace(".", ",")


for nom, (lieu, objet, lignes) in DEVIS.items():
    c = canvas.Canvas(f"{ICI}/{nom}.pdf", pagesize=A4, invariant=1)
    W, H = A4
    c.setFont("SansB", 15); c.drawString(40, H - 50, "Toitures du Banc (entreprise fictive)")
    c.setFont("Sans", 9); c.drawString(40, H - 64, "Zone artisanale, 22000 Saint-Brieuc · SIRET 000 000 000 00000")
    c.setFont("SansB", 13); c.drawString(360, H - 50, "DEVIS N° BANC-2026")
    c.setFont("Sans", 9); c.drawString(360, H - 64, f"Chantier : {lieu}")
    c.setFont("SansB", 10); c.drawString(40, H - 110, f"Objet : {objet}")
    y = H - 140
    c.setFont("SansB", 9)
    for x, t in [(40, "Désignation"), (370, "Qté"), (410, "U"), (450, "P.U. HT"), (510, "Total HT")]:
        c.drawString(x, y, t)
    y -= 20
    c.setFont("Sans", 9)
    for des, q, u, pu in lignes:
        mots, ligne, rangs = des.split(), "", []
        for m in mots:
            if pdfmetrics.stringWidth(ligne + " " + m, "Sans", 9) > 320:
                rangs.append(ligne); ligne = m
            else:
                ligne = (ligne + " " + m).strip()
        rangs.append(ligne)
        c.drawString(40, y, rangs[0]); c.drawString(370, y, str(q)); c.drawString(410, y, u)
        c.drawRightString(500, y, euros(pu)); c.drawRightString(W - 40, y, euros(q * pu))
        for r in rangs[1:]:
            y -= 12; c.drawString(40, y, r)
        y -= 18
    c.save()

# L12 : la photo d'une page de carnet, écrite à la main (gouttière et descentes).
im = Image.new("RGB", (900, 520), (247, 244, 232))
d = ImageDraw.Draw(im)
for y in range(70, 520, 56):
    d.line([(30, y), (870, y)], fill=(196, 208, 226), width=2)
f = ImageFont.truetype(f"{FONTS}/DejaVuSans.ttf", 34)
for i, t in enumerate(["Zinguerie à prévoir :", "- gouttière zinc demi-ronde de 25 : 12 m", "- 2 descentes zinc Ø80 de 3 m"]):
    d.text((50, 80 + i * 112), t, font=f, fill=(28, 40, 96))
im.rotate(1.5, expand=False, fillcolor=(247, 244, 232)).save(f"{ICI}/photo-zinguerie.jpg", quality=80)
