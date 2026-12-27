"""Download supported Hugging Face training datasets outside source control.

Example:
    python scripts/download_hf_datasets.py --dataset plate_detection --org thundarstrom
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from huggingface_hub import snapshot_download
from huggingface_hub.utils import HfHubHTTPError


DATASETS = {
    'plate_detection': 'indian-license-plate-detection',
}
PROJECT_ROOT = Path(__file__).resolve().parents[1]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Download a supported Hugging Face dataset.')
    parser.add_argument('--dataset', choices=DATASETS, required=True, help='Dataset key to download.')
    parser.add_argument('--org', required=True, help='Hugging Face organization or account name.')
    parser.add_argument('--output-dir', type=Path, help='Optional local destination directory.')
    parser.add_argument('--force', action='store_true', help='Refresh files even if already present locally.')
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    repo_id = f"{args.org}/{DATASETS[args.dataset]}"
    output_dir = args.output_dir or PROJECT_ROOT / 'data' / 'datasets' / f'{args.dataset}_combined'
    output_dir = output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    print(f'Downloading dataset: {repo_id}')
    print(f'Local directory: {output_dir}')
    try:
        downloaded_path = snapshot_download(
            repo_id=repo_id,
            repo_type='dataset',
            local_dir=str(output_dir),
            force_download=args.force,
        )
    except HfHubHTTPError as error:
        print(f'Could not download {repo_id}: {error}', file=sys.stderr)
        return 2
    except OSError as error:
        print(f'Local storage or network error: {error}', file=sys.stderr)
        return 3

    expected_splits = [output_dir / split / 'images' for split in ('train', 'valid', 'test')]
    missing_splits = [str(path.relative_to(output_dir)) for path in expected_splits if not path.is_dir()]
    if missing_splits:
        print(
            'Dataset metadata downloaded, but the repository does not include the expected image splits: '
            + ', '.join(missing_splits)
            + '. No training will be started. Obtain the image archive or an access-enabled dataset revision first.',
            file=sys.stderr,
        )
        return 4

    print(f'Dataset downloaded to: {downloaded_path}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
