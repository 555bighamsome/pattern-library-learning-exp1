# Pattern Library Learning — Experiment 1

Code, processed data, and analysis for **Experiment 1** of the *Online Library
Learning in Human Visual Puzzle Solving* project. Participants reconstruct
10×10 binary grid patterns by composing primitive operations and reusable
**helpers** (saved sub-programs).

**Experiment 1 at a glance:** 30 participants × 14 target patterns = 420 trials,
1,649 process steps.

## Repository structure

```
experiment/   Web experiment (front-end + PHP data endpoints)
  index.html, routes/, js/, css/
  save_data.php, setup_database.php      ← read DB creds from env vars
  db_config.example.php                  ← template; copy to db_config.php on server
data/         Processed behavioral dataset (see data/README.md)
  participants.csv, trials.csv, steps.csv
  helpers_actions.csv, helper_definitions.csv
  programs_and_helpers.{json,csv}, solution_sequences.csv
  key_metrics.csv, dataset_metadata.json
analysis/     plot_all_participants_v2.py  ← per-participant figures
```

## Running the experiment locally

```bash
cd experiment
python3 -m http.server 8000
# open http://localhost:8000
```

The PHP endpoints (`save_data.php`, `setup_database.php`) require a database and
read credentials from the environment variables `DB_HOST`, `DB_NAME`,
`DB_USER`, `DB_PASS`. On the production server, copy `db_config.example.php` to
`db_config.php` and fill in your own credentials (this file is gitignored).

## Data

See [`data/README.md`](data/README.md) for full field-level documentation.
Note: in Experiment 1, diagonal reflection appears as `reflect_d`.

## Security

No credentials are committed to this repository. `db_config.php` is gitignored;
only the credential-free `db_config.example.php` template is tracked.
