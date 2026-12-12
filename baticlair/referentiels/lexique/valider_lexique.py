"""Contrôle du paquet et de ses cas de reconnaissance, sans modification de données."""
from pathlib import Path
import json
import re
import unicodedata
from collections import Counter

ROOT = Path(__file__).parent
def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))

def normalize(text):
    text = ''.join(c for c in unicodedata.normalize("NFKD", text.casefold())
                   if not unicodedata.combining(c))
    return ' '.join(re.findall(r"[a-z0-9]+", text))

def contains(text, token):
    return f" {token} " in f" {text} "

def identify(phrase, terms):
    """Référence pour les cas fournis, à brancher sur le découpage existant par poste."""
    text = normalize(phrase)
    matches = []
    for entry in terms:
        if any(contains(text, token) for token in entry["contexte"]["negatifs"]):
            continue
        for alias in entry["alias"]:
            word = alias["normalisee"]
            if not contains(text, word):
                continue
            mode = alias["mode"]
            context = any(token != word and contains(text, token)
                          for token in entry["contexte"]["positifs"])
            jambon = word in ("jambon", "jambons")
            if mode != "lexical" and not context and not jambon:
                continue
            status = "reconnu"
            if mode == "confirmation":
                status = "confirmer" if context else "clarifier"
            elif entry["statut"] == "a_reviser":
                status = "revue"
            for match in re.finditer(r"(?<![a-z0-9])" + re.escape(word) + r"(?![a-z0-9])", text):
                matches.append((match.start(), match.end(), entry["id"], status))
    # Les expressions longues dominent leurs mots inclus à position égale.
    kept = [
        (ident, status) for start, end, ident, status in matches
        if not any(other_start <= start and other_end >= end
                   and (other_start, other_end) != (start, end)
                   for other_start, other_end, _, _ in matches)
    ]
    return set(kept)


if __name__ == "__main__":
    from jsonschema import Draft202012Validator
    data = read("lexique_couverture_zinguerie.json")
    schema = read("schema_lexique.json")
    Draft202012Validator.check_schema(schema)
    Draft202012Validator(schema).validate(data)
    ids, aliases = set(), set()
    for entry in data["entrees"]:
        assert entry["id"] not in ids, entry["id"]
        ids.add(entry["id"])
        assert set(entry["sources"]) <= set(data["sources"])
        for alias in entry["alias"]:
            key = alias["normalisee"]
            assert key == normalize(alias["forme"]) and key not in aliases, key
            assert alias["source"] in entry["sources"]
            aliases.add(key)
    tests = read("cas_recette.json")
    assert len({c["id"] for c in tests["cas"]}) == len(tests["cas"])
    for case in tests["cas"]:
        got = identify(case["texte"], data["entrees"])
        wanted = {tuple(pair) for pair in case.get("inclut", [])}
        assert wanted <= got, (case["id"], wanted, got)
        assert not {ident for ident, _ in got} & set(case.get("exclut", [])), (case["id"], got)
    print(f"{len(ids)} termes, {len(aliases)} formes, {len(tests['cas'])} cas réussis.")
    print(dict(Counter(e["statut"] for e in data["entrees"])))
