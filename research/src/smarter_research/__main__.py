"""Collect evidence from the command line, without the backend or the web app.

python -m smarter_research "Company name" --website company.com --ticker ABC
"""

import argparse

from smarter_research.engine import collectors_for, run
from smarter_research.schema import Subject

parser = argparse.ArgumentParser(prog="smarter_research", description=__doc__)
parser.add_argument("name")
parser.add_argument("--website")
parser.add_argument("--ticker")
parser.add_argument("--location")
args = parser.parse_args()

subject = Subject(
    slug="cli", name=args.name, website=args.website, ticker=args.ticker, location=args.location
)
for event in run(subject, collectors_for(subject)):
    print(event.model_dump_json(indent=2))
