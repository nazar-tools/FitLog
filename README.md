# Fit Log v95

This folder contains the full static app. It needs no build step or dependencies.

## Update an existing copy

1. Export a backup from Fit Log. Keep it outside the repository.
2. Copy the contents of this folder into the existing FitLog repository. Keep `index.html` at the root alongside `sw.js`, `css`, `icons` and `js`. Include the new `js/progression.js` file.
3. Commit and publish the files together. Open the usual app URL while online and tap **Reload** when the update appears. Keep the same browser and site address so Fit Log can read your saved data.

To preview a separate copy on a computer, run `python -m http.server 8000` in this folder and open http://localhost:8000. That address has its own storage. To run the tests with Node.js installed, use `npm test`.

## Log your next lift

On Home, find **Workout → Next lifts**. Choose barbell bench press, squat or deadlift. Check **Next session tips** and **RPE** in Settings if those controls are hidden.

- Pick a session type, then tap **Use sets**. Log warm-ups separately. Adjust the weight and reps to what you actually lifted before saving.
- Rate the last work set. RPE 8 means you could have done two more good reps. The highest RPE you enter for a work set counts.
- Tap **Why?** on the exercise page to see how Fit Log chose your next target. Editing or deleting a logged session also updates the target.

The first suggestion uses about 85% of the heaviest set of 5–8 reps in up to three recent unclassified sessions. Without a suitable set, you choose the starting weight. Two easy sets of five lead to three sets of five. From there, build up to three sets of six, then add 5 lb or 2.5 kg. The app holds or reduces the target after hard sessions.

Light practice, low energy and short sessions leave the main progression alone. **Sick day** shows no target and saves no workout. Choose **Back after a break** for an easier session when ready. A logged stop for pain pauses suggestions until you record a return session.

All workout data stays in your browser. This package contains no personal training log.
