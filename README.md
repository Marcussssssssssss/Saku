# Saku

Track spending in Malaysian ringgit (RM), set a monthly budget and compare 2 to 12 months or calendar years in Insights. Filter purchases by name or category and export the results as a CSV file.

[Live demo](https://marcussssssssssss.github.io/Saku/) · [Docker check](https://github.com/Marcussssssssssss/Saku/actions/workflows/check.yml)

![Saku dashboard with the Kuala Lumpur skyline, a monthly budget, recent purchases and spending by category](docs/overview.png)

Use sample data only. The demo includes the current year and five previous years. Expenses are saved in your browser and are lost if you clear site data.

## Run locally

From the project folder, start Saku with either Node.js or Docker.

### Node.js 24

```sh
npm start
```

### Docker

```sh
docker build -t saku .
docker run --rm -p 127.0.0.1:3000:8080 saku
```

For either option, open [http://127.0.0.1:3000](http://127.0.0.1:3000/). Press `Ctrl+C` in the terminal to stop the server.

## Tests

With Node.js 24 installed, run `npm test` from the project folder.
