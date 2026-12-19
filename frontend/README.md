# WarmGrid • CryoStack
## Winter relief demo with live forecasts

This frontend uses Open-Meteo forecasts for the demo shelters and Open-Meteo geocoding to look up Indian cities. The workflow for accounts, shelter requests, stock, allocations and deliveries still operates in one browser. Use fictional demo records only.

### Run the app

Extract the ZIP into a new directory and open the folder that contains package.json. The project was tested with Node.js 24 and npm 11. No API key or .env file is needed for the default demo.

```sh
npm ci
npm test
npm run check:apis
npm run dev
```

Open the local URL printed by Vite. Use **Login → NGO Admin → Enter demo workspace**. If using the same browser and port as an earlier demo, local data can carry over. To start fresh without changing saved data, open a private window.

- **npm test** runs offline tests of weather, WPI, allocation, inventory and delivery transitions.
- **npm run check:apis** calls the public services. It checks Pune, an unknown city, and forecasts including wind and overnight feels-like lows for New Delhi, Shimla and Jaipur. Run it before the presentation. The forecast values will change.
- **npm run lint** and **npm run build** validate the source and build the Vite production bundle. The map loads when its route opens.

### Walk through the demo

1. Open the dashboard. Wait for the weather check to finish. The initial dataset has 300 blankets requested and 200 available.
2. On **Weather & allocation**, compare the weather timestamps and overnight feels-like lows. Review the WPI explanation for each shelter. Live forecasts can change the order of shelters.
3. Choose **Generate allocation**. Check that the proposal totals 200 blankets and that no shelter receives more than it requested. Review any missing weather before approval.
4. Choose **Approve allocation**. The system reserves the blankets and creates delivery tasks. A change to the overnight forecast used for scoring, shelter details, requests or stock may require recalculation.
5. Sign out, choose a volunteer profile in the same browser and open **Volunteer**. Claim a task, confirm pickup, start delivery and confirm delivery. The delivered quantity moves out of reserved stock once.
6. Open **Map** and select a shelter for its weather and WPI. Use **Zoom to nearby pins** if two markers overlap. To look up a location, open **Shelters → Add shelter**, enter Pune in City, and choose **Find city**. Select a result to fill city and state. Enter the actual shelter coordinates manually before saving. A city centre is only a reference point.

### Data sources and limitations

The default local demo uses `VITE_USE_MOCK_DATA=true` for local operations and `VITE_WEATHER_SOURCE=open-meteo` for forecasts. Keep these settings together. To rehearse with sample weather, put `VITE_WEATHER_SOURCE=demo` in .env.local and restart Vite. City search and map tiles still need a network connection. The sample weather is labelled in the app.

- [Open-Meteo forecast](https://open-meteo.com/en/docs) and [geocoding](https://open-meteo.com/en/docs/geocoding-api) use [CC BY 4.0 attribution](https://creativecommons.org/licenses/by/4.0/). Place data comes from [GeoNames](https://www.geonames.org/). The free API is for non-commercial use, subject to [provider limits](https://open-meteo.com/en/terms). Review those terms before wider deployment.
- Open-Meteo receives the typed city name on explicit search, or coordinates rounded to two decimal places on forecast lookup. The app does not send shelter names, contacts or occupant records with these requests. A rounded position can still identify an area. Use fictional or publicly approved locations only.
- WarmGrid calculates the minimum hourly apparent temperature for the remaining or next 18:00–06:00 IST period. Times are displayed in IST. The priority calculator uses that minimum, with the original demo weights. WPI is a demonstration heuristic requiring manual review.
- Forecasts are shared in memory for up to 15 minutes. Missing, old or incomplete data triggers a warning and the existing cold-exposure fallback of 50/100. It never substitutes sample weather in live mode. Use **Retry weather** after connectivity returns.
- The existing Leaflet map uses [OpenStreetMap](https://www.openstreetmap.org/copyright) and its [tile service policy](https://operations.osmfoundation.org/policies/tiles/).

### AWS handoff

The demo uses localStorage, without production authentication or cross-device conflict protection. The API paths in src/services/api.ts describe the intended backend. Connecting the production backend still requires Cognito, server-side permission checks, authoritative weather and scoring, and atomic stock reservation and task claims. With a configured backend and mock mode disabled, the front end expects GET /weather to return WeatherData records. Implement that endpoint before switching modes.

Never commit credentials. VITE_ variables are public browser configuration.
