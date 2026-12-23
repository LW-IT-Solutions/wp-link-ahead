=== Link Ahead ===
Contributors: lwitsolutions
Tags: internal links, scheduled posts, editorial, series, polylang
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 0.4.0
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Link to scheduled or draft posts today. The text stays unlinked until the target is published, then it becomes a link on its own.

== Description ==

Planning a series means writing part 1 while part 3 is still scheduled. A normal link to part 3 leads to a 404 page until its publication date, and adding the links later means editing every earlier post again.

Link Ahead solves this with a placeholder link:

* Select text in the block editor, click **Link Ahead** in the toolbar and pick a scheduled, draft or pending post, page or entry of any other public post type. The search also finds a post by its ID.
* Until the target is published, visitors see plain text. The post content contains no link address for it; only the post ID is kept in a data attribute.
* From the moment the target is published, the same text is a normal link to it.
* With Polylang or WPML, a placeholder resolves to the translation in the language of the current post.
* Clicking a placeholder in the editor shows its target and state, and offers **Change target**, **Turn into a normal link** (once the target is published) and **Remove Link Ahead**.
* The **Link Ahead** panel in the post sidebar lists the placeholders of the post with the state of each target, and the posts that already wait for this one. Before publishing, the publish panel names placeholders whose target is still a draft, private, trashed or deleted.
* **Tools → Link Ahead** (visible to Editors and Administrators) lists the placeholders, including shortcodes, in the posts you can edit, with the source post and the current state of the target in the language of that post: scheduled, published, still a draft, private, in the trash or missing. It reads up to the 500 most recent posts that contain placeholders and says so when there are more.

= How it works =

The editor stores `<a class="link-ahead" data-link-ahead="123">text</a>`. An anchor without `href` is valid HTML and is displayed as plain text. When a post is rendered, the plugin adds the `href` for every target that is published and publicly viewable.

Because the placeholder is ordinary markup, the text stays readable when the plugin is deactivated; it is simply not linked. The plugin stores no options and no data of its own, so there is nothing to clean up on uninstall.

The editor reads the possible targets through the plugin's own REST route `link-ahead/v1/targets` on the same site. It returns only posts the current user can edit or read. The picker searches all public post types; the filter `link_ahead_post_types` changes the list.

For the classic editor there is a shortcode: `[link_ahead id="123"]link text[/link_ahead]`. The ID is the number in the editor address of the target post (`post.php?post=123`). Unlike the block editor markup, a shortcode shows as plain shortcode text while the plugin is deactivated.

= Page caches =

A page cache may still hold the old copy of a linking post, with plain text where the link should now be, or with a link to a target that was unpublished again. When a target is published, or a published target is set back to draft, private, scheduled or trash, Link Ahead therefore:

* clears the object cache of the posts that link to it or to one of its translations (Polylang or WPML; up to 200, the most recent first),
* asks these page caches to purge the linking posts, if they are active: LiteSpeed Cache, WP Super Cache, W3 Total Cache, WP Rocket, WP Fastest Cache and Cache Enabler (only their public purge functions or actions are used),
* fires the action `link_ahead_target_published( $post_id, $linking_ids )`, or `link_ahead_target_unpublished( $post_id, $linking_ids )`, so other caches can purge exactly those pages. The actions only fire if at least one post links to the target.

Some page caches already clear related pages when a post is published. The purge above is meant for setups that only clear the published post itself. It can be switched off with `add_filter( 'link_ahead_purge_page_caches', '__return_false' );`.

= Privacy =

Link Ahead makes no external requests, sets no cookies and stores no personal data.

== Installation ==

1. Install the plugin through **Plugins → Add New Plugin** or upload the `link-ahead` folder to `/wp-content/plugins/`.
2. Activate it. There are no settings. The plugin list links to the report under **Tools → Link Ahead**.

= How to use =

1. Open a post or page in the block editor and select the text that should become the link.
2. In the block toolbar, open the arrow menu for more formats and choose **Link Ahead**.
3. Type part of the title (or the post ID) into **Find a scheduled or draft post** and pick the target from the list. Scheduled posts come first, the soonest on top, then pending posts and drafts.
4. Save the post. In the editor the text is tinted; on the front end it stays plain text until the target is published and then becomes a link.
5. The **Link Ahead** panel in the post sidebar shows all placeholders of the post and their state.
6. To check all placeholders of the site, go to **Tools → Link Ahead** (Editors and Administrators). The page shows tiles for linked, waiting and placeholders that need attention, a timeline of upcoming publications and a table with every placeholder, its post and the state of its target. The tiles and the ring chart filter the table.

== Frequently Asked Questions ==

= Can visitors find out the address of the scheduled post? =

As long as the target is not published, the anchor in the post content has no `href`; only the post ID is kept in the `data-link-ahead` attribute. The plugin also removes an `href` that was added to a placeholder by hand.

= How do I remove or change a placeholder? =

Click into the placeholder text in the block editor and open **Link Ahead** from the arrow menu for more formats. **Remove Link Ahead** keeps the text without the placeholder, **Change target** picks another post, and **Turn into a normal link** replaces the placeholder with a regular link once the target is published.

= Who sees Tools → Link Ahead? =

Users who can edit other users' posts, by default Editors and Administrators. The report lists only placeholders in posts the current user can edit.

= What happens if the target is deleted or never published? =

The text stays unlinked. **Tools → Link Ahead** marks such placeholders so they can be fixed.

= Does it work with custom post types? =

Yes. The front end resolves placeholders for any public post type, and the picker in the editor searches all public post types. The filter `link_ahead_post_types` narrows or extends the list.

= Why does a published target still show as text? =

A page cache is most likely serving an older copy. Purge the page cache or wait until it expires.

= Can a placeholder be used inside a button or a navigation link? =

No. Like the normal link, the format is not offered inside buttons and navigation links, because a link inside a link is not valid HTML. If the selected text already contains a normal link, the placeholder replaces it.

== Screenshots ==

1. Picking a scheduled post in the block editor. Scheduled posts come first, with the time until publication.
2. Tools → Link Ahead: overview, timeline of upcoming publications and all placeholders with the state of their target.
3. The Link Ahead panel in the post sidebar lists the placeholders of the post.
4. Clicking a placeholder shows its target and offers Change target and Remove Link Ahead.

== Changelog ==

= 0.4.0 =
* Editor: the picker searches all public post types and finds a post by its ID; scheduled posts come first, the soonest on top. One request to the plugin's own REST route replaces two core requests, so no 404 errors appear in the browser console for pages.
* Editor: clicking a placeholder shows its target with a link to edit it, and offers Change target and, once the target is published, Turn into a normal link.
* Editor: the popover names the selected words, keeps the results visible while searching, announces the number of results to screen readers and explains an empty list. Home and End jump to the first and last result.
* Editor: a normal link inside the selection is replaced instead of nesting two links; the format is no longer offered inside buttons and navigation links.
* Editor: new Link Ahead panel in the post sidebar with all placeholders of the post and the posts that wait for it; the publish panel names placeholders that need attention.
* Report: the tiles and the ring chart filter the table; "No placeholder matches" has a reset button; dots on the same day no longer overlap; the post column shows status, type and language; help tabs explain the states.
* Report: plugin list link "Report"; number of scanned posts; posts without a title show "(no title)".
* Code: all output escaped at the point of output, LF line endings, WordPress coding standards. Tested up to WordPress 7.2.

= 0.3.2 =
* With WPML, publishing or unpublishing a post now also purges posts whose placeholder points to another translation of it.
* Readme: usage instructions, clearer wording, tested up to WordPress 7.1.

= 0.3.1 =
* Editor: the focus ring of the entries in the post picker is no longer cut off by the scrolling list.

= 0.3.0 =
* Report: a ring chart shows the share of linked, waiting and placeholders that need attention, with the share that is linked or scheduled in the middle; the tiles count up once (not with reduced motion).
* Report: the dots on the timeline name their post and date on hover or focus, and choosing one shows only the placeholders that point to that post.
* Report: "To fix" lists every placeholder that needs attention with a direct link to the step that fixes it (schedule the target, open the trash, edit the post).
* Report: search over posts, link texts and targets with marked hits (shortcut /); the group links filter without reloading the page.
* Editor: the search term is marked in the results, scheduled posts show how long until they are published, and the arrow keys move through the results.

= 0.2.0 =
* Tools → Link Ahead opens with tiles for all, waiting, linked and placeholders that need attention, plus filter views for each group.
* A timeline shows when the waiting links turn on, with date, relative time and number of placeholders per target.
* Every state has a colored badge with an icon; placeholders that need attention are listed first, each with a short hint on what to do.
* Empty report: a short guide on how to add the first placeholder.
* The link picker in the editor shows the status as a colored marker and the post type as a label; placeholders are tinted in the editor canvas.
* Narrow screens: the report table turns into stacked cards, filter links are at least 40 px high.
* Front end, stored markup and cache purging are unchanged.

= 0.1.1 =
* With WPML, a placeholder resolves to the translation in the language of the post that contains it, also in the report under Tools.
* The readme states the limits of the report (500 posts) and of the cache purge (200 linking posts).
* One prefix for all PHP functions and constants (link_ahead_). Shortcode, actions, filter and stored markup are unchanged.

= 0.1.0 =
* First version: placeholder format for the block editor, rendering on the front end, Polylang and WPML support, shortcode, report under Tools.

== Upgrade Notice ==

= 0.4.0 =
Picker for all public post types, Change target and Turn into a normal link in the editor, a sidebar panel per post and filtering tiles in the report. Stored markup is unchanged.
