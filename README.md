Pong — Local 2-player (Flask + JS)

Run locally (Windows):

1. Create a virtualenv (recommended):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

2. Start the server:

```powershell
python app.py
```

3. Open http://127.0.0.1:5000 in your browser.

Controls:
- Left paddle: W / S
- Right paddle: Arrow Up / Arrow Down
- Pause toggle: Space

The game runs entirely in the browser; Flask only serves the files.
