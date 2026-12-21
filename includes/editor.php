<?php
/**
 * Block editor: a rich-text format "Link Ahead" in the formatting toolbar and,
 * in the post editor, a panel that lists the placeholders of the post.
 *
 * The scripts are plain JavaScript on top of the wp.* globals, so they ship
 * without a build step and the files in the plugin are the source.
 *
 * @package LinkAhead
 */

defined( 'ABSPATH' ) || exit;

/**
 * Loads the format script and its translations in the block editor, and the
 * panel script in the post editor only (not in the site or widget editor).
 */
function link_ahead_enqueue_editor() {
	$handle = 'link-ahead-editor';
	wp_enqueue_script(
		$handle,
		plugins_url( 'assets/editor.js', LINK_AHEAD_FILE ),
		array( 'wp-a11y', 'wp-api-fetch', 'wp-components', 'wp-data', 'wp-element', 'wp-i18n', 'wp-rich-text', 'wp-block-editor', 'wp-url' ),
		LINK_AHEAD_VERSION,
		true
	);
	wp_set_script_translations( $handle, 'link-ahead' );
	link_ahead_enqueue_editor_style();

	$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
	if ( ! $screen || 'post' !== $screen->base ) {
		return;
	}
	wp_enqueue_script(
		'link-ahead-panel',
		plugins_url( 'assets/panel.js', LINK_AHEAD_FILE ),
		array( 'wp-api-fetch', 'wp-components', 'wp-data', 'wp-editor', 'wp-element', 'wp-i18n', 'wp-plugins', 'wp-url', 'link-ahead-editor' ),
		LINK_AHEAD_VERSION,
		true
	);
	wp_set_script_translations( 'link-ahead-panel', 'link-ahead' );
	wp_localize_script(
		'link-ahead-panel',
		'linkAheadPanel',
		array(
			'reportUrl' => current_user_can( 'edit_others_posts' ) ? admin_url( 'tools.php?page=link-ahead' ) : '',
		)
	);
}
add_action( 'enqueue_block_editor_assets', 'link_ahead_enqueue_editor' );

/**
 * The same small stylesheet serves the popover and the panel (outer editor
 * frame) and the tint of placeholders (content iframe). Front end stays untouched.
 */
function link_ahead_enqueue_editor_style() {
	if ( ! is_admin() ) {
		return;
	}
	wp_enqueue_style(
		'link-ahead-editor',
		plugins_url( 'assets/editor.css', LINK_AHEAD_FILE ),
		array(),
		LINK_AHEAD_VERSION
	);
}
add_action( 'enqueue_block_assets', 'link_ahead_enqueue_editor_style' );
