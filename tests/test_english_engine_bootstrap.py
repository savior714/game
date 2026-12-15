from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def test_english_engine_initializes_domain_keys_from_words_before_entries() -> None:
    engine = (ROOT / "learning" / "english" / "engine.js").read_text(encoding="utf-8")

    assert "function initDomainKeys()" in engine
    assert "DOMAIN_KEYS = Object.keys(WORDS);" in engine
    assert "initDomainKeys();" in engine

    init_idx = engine.index("initDomainKeys();")
    entries_idx = engine.index("buildGeneralEntries")
    assert init_idx < entries_idx
