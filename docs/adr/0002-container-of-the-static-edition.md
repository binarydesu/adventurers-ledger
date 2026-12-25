# The static edition has a Dockerfile, but no published image

The release has the zip of the static edition. A Dockerfile for a build at home adds this zip to the image of a
5etools site. The project publishes no image of the static edition.

The finished image of the home build has all book data, so no workflow may build or publish it. An image with only the
files of the Ledger would hold the same files as the zip, and somebody would have to take care of both.

The Dockerfile changes files of 5etools: the menu and the precache list. It stops with an error when it does not find
the place for a change. It comes after release 0.4.0.
