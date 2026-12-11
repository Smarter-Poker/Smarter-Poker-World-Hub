import os
import re
import sys

# The token is read from the environment and is never printed.
token = os.environ.get("VERCEL_TOKEN", "").strip()
if not token:
    sys.exit("Missing required environment variable VERCEL_TOKEN.")

files = [
    "/Users/smarter.poker/Documents/Smarter-Poker-World-Hub/.env.local",
    "/Users/smarter.poker/Documents/club-arena/.env"
]

for file_path in files:
    try:
        with open(file_path, "r") as f:
            content = f.read()
        
        # Replace the token
        content = re.sub(r'VERCEL_TOKEN="[^"]+"', f'VERCEL_TOKEN="{token}"', content)
        content = re.sub(r"VERCEL_TOKEN='[^']+'", f'VERCEL_TOKEN="{token}"', content)
        content = re.sub(r"VERCEL_TOKEN=.*", f'VERCEL_TOKEN="{token}"', content)
        
        with open(file_path, "w") as f:
            f.write(content)
        print(f"Updated {file_path}")
    except Exception as e:
        print(f"Failed to update {file_path}: {e}")

