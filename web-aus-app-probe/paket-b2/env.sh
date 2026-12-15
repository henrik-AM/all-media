# Lädt SUPABASE_TOKEN aus dem Vault in die laufende Shell (nicht committen, steht nur der Pfad drin).
Z="/Users/henrik.dikta/Library/CloudStorage/OneDrive-Persönlich/Business/AI/Henrik/2.Gehirn.md/04 Ressourcen/Zugangsdaten"
export SUPABASE_TOKEN=$(grep -ho 'sbp_[A-Za-z0-9]\{40,\}' "$Z"/Supabase.md | head -1)
