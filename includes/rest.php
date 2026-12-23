<?php
/**
 * REST route for the block editor: link-ahead/v1/targets.
 *
 * One request finds possible targets in every public post type (search) or
 * returns the state of the targets of one post (include). It only returns
 * titles of posts the current user may edit or read and sends nothing anywhere.
 *
 * @package LinkAhead
 */

defined( 'ABSPATH' ) || exit;

/** Most results the picker shows at once. */
const LINK_AHEAD_PICKER_LIMIT = 20;

/**
 * Post types a placeholder can point to: all public, viewable types except media.
 *
 * @return string[]
 */
function link_ahead_post_types() {
	$types = array();
	foreach ( get_post_types( array( 'public' => true ), 'names' ) as $type ) {
		if ( 'attachment' !== $type && is_post_type_viewable( $type ) ) {
			$types[] = $type;
		}
	}
	/**
	 * Filters the post types the picker in the block editor searches.
	 *
	 * @param string[] $types Post type names.
	 */
	$types = apply_filters( 'link_ahead_post_types', $types );
	return array_values( array_filter( array_map( 'strval', (array) $types ), 'post_type_exists' ) );
}

/**
 * Registers the route.
 */
function link_ahead_register_rest() {
	register_rest_route(
		'link-ahead/v1',
		'/targets',
		array(
			'methods'             => WP_REST_Server::READABLE,
			'callback'            => 'link_ahead_rest_targets',
			'permission_callback' => 'link_ahead_rest_permission',
			'args'                => array(
				'search'       => array(
					'type'      => 'string',
					'default'   => '',
					'maxLength' => 200,
				),
				'include'      => array(
					'type'     => 'array',
					'items'    => array( 'type' => 'integer' ),
					'default'  => array(),
					'maxItems' => 50,
				),
				'skip'         => array(
					'type'    => 'integer',
					'default' => 0,
					'minimum' => 0,
				),
				'context_post' => array(
					'type'    => 'integer',
					'default' => 0,
					'minimum' => 0,
				),
				'incoming'     => array(
					'type'    => 'boolean',
					'default' => false,
				),
			),
		)
	);
}
add_action( 'rest_api_init', 'link_ahead_register_rest' );

/**
 * Only users who can write posts use the picker.
 *
 * @return bool
 */
function link_ahead_rest_permission() {
	return current_user_can( 'edit_posts' );
}

/**
 * Short state text of a post, in the words of the report.
 *
 * @param WP_Post $post Post.
 * @return string
 */
function link_ahead_status_label( WP_Post $post ) {
	switch ( $post->post_status ) {
		case 'draft':
			return __( 'Draft', 'link-ahead' );
		case 'pending':
			return __( 'Pending review', 'link-ahead' );
		default:
			$state = link_ahead_target_state( $post->ID );
			return $state['label'];
	}
}

/**
 * Data the editor needs about one post.
 *
 * @param WP_Post $post Post the user may read.
 * @return array
 */
function link_ahead_rest_item( WP_Post $post ) {
	$state    = link_ahead_target_state( $post->ID );
	$type     = get_post_type_object( $post->post_type );
	$language = '';
	if ( function_exists( 'pll_get_post_language' ) ) {
		$language = (string) pll_get_post_language( $post->ID, 'slug' );
	}
	return array(
		'id'           => (int) $post->ID,
		'resolved'     => (int) $post->ID,
		'title'        => html_entity_decode( wp_strip_all_tags( (string) $post->post_title ), ENT_QUOTES, 'UTF-8' ),
		'status'       => (string) $post->post_status,
		'status_label' => link_ahead_status_label( $post ),
		'key'          => $state['key'],
		'group'        => $state['group'],
		'hint'         => link_ahead_state_hint( $state['key'], $state['time'] ),
		'date_gmt'     => 'future' === $post->post_status ? gmdate( 'c', (int) get_post_time( 'U', true, $post ) ) : '',
		'type'         => $type ? (string) $type->labels->singular_name : (string) $post->post_type,
		'language'     => strtoupper( $language ),
		'edit_link'    => current_user_can( 'edit_post', $post->ID ) ? (string) get_edit_post_link( $post->ID, 'raw' ) : '',
		'link'         => link_ahead_public_url( $post->ID ),
	);
}

/**
 * State of one placeholder target, resolved like the front end does it.
 *
 * @param int $id           Target ID as stored in the content.
 * @param int $context_post Post that contains the placeholder, 0 if unknown.
 * @return array
 */
function link_ahead_rest_placeholder( $id, $context_post ) {
	$resolved = $context_post ? link_ahead_translated_id( $id, $context_post ) : $id;
	$post     = get_post( $resolved );
	$state    = link_ahead_target_state( $resolved );
	$empty    = array(
		'id'           => (int) $id,
		'resolved'     => (int) $resolved,
		'title'        => '',
		'status'       => '',
		'status_label' => $state['label'],
		'key'          => $state['key'],
		'group'        => $state['group'],
		'hint'         => link_ahead_state_hint( $state['key'] ),
		'date_gmt'     => '',
		'type'         => '',
		'language'     => '',
		'edit_link'    => '',
		'link'         => '',
	);
	if ( ! $post ) {
		return $empty;
	}
	if ( ! current_user_can( 'read_post', $post->ID ) ) {
		// Neither title nor date of a post the user may not read.
		$empty['status_label'] = 'linked' === $state['key'] ? $state['label'] : __( 'Not visible to you', 'link-ahead' );
		$empty['hint']         = '';
		return $empty;
	}
	$item       = link_ahead_rest_item( $post );
	$item['id'] = (int) $id;
	return $item;
}

/**
 * Posts that contain a placeholder for the given post, for the editor panel.
 *
 * @param int $post_id Post that is being edited.
 * @return array[]
 */
function link_ahead_rest_incoming( $post_id ) {
	$items = array();
	foreach ( link_ahead_find_linking_posts( link_ahead_translation_ids( $post_id ), 50 ) as $id ) {
		$post = get_post( $id );
		if ( ! $post || (int) $post_id === (int) $id || ! current_user_can( 'read_post', $id ) ) {
			continue;
		}
		$status  = get_post_status_object( $post->post_status );
		$items[] = array(
			'id'           => (int) $id,
			'title'        => html_entity_decode( wp_strip_all_tags( (string) $post->post_title ), ENT_QUOTES, 'UTF-8' ),
			'status_label' => $status ? (string) $status->label : (string) $post->post_status,
			'edit_link'    => current_user_can( 'edit_post', $id ) ? (string) get_edit_post_link( $id, 'raw' ) : '',
		);
	}
	return $items;
}

/**
 * Search result order: scheduled first (soonest first), then pending, then drafts (last edited first).
 *
 * @param WP_Post $a First post.
 * @param WP_Post $b Second post.
 * @return int
 */
function link_ahead_rest_order( $a, $b ) {
	$rank = array(
		'future'  => 0,
		'pending' => 1,
		'draft'   => 2,
	);
	$ra   = isset( $rank[ $a->post_status ] ) ? $rank[ $a->post_status ] : 3;
	$rb   = isset( $rank[ $b->post_status ] ) ? $rank[ $b->post_status ] : 3;
	if ( $ra !== $rb ) {
		return $ra - $rb;
	}
	if ( 'future' === $a->post_status ) {
		return strcmp( $a->post_date_gmt, $b->post_date_gmt );
	}
	return strcmp( $b->post_modified_gmt, $a->post_modified_gmt );
}

/**
 * Handles GET link-ahead/v1/targets.
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response|WP_Error
 */
function link_ahead_rest_targets( WP_REST_Request $request ) {
	$context_post = absint( $request['context_post'] );
	if ( $context_post && ! current_user_can( 'edit_post', $context_post ) ) {
		$context_post = 0;
	}

	$include = array_slice( array_values( array_unique( array_filter( array_map( 'absint', (array) $request['include'] ) ) ) ), 0, 50 );
	if ( $include || $request['incoming'] ) {
		$items = array();
		foreach ( $include as $id ) {
			$items[] = link_ahead_rest_placeholder( $id, $context_post );
		}
		$data = array(
			'items' => $items,
			'more'  => false,
		);
		if ( $request['incoming'] && $context_post ) {
			$data['incoming'] = link_ahead_rest_incoming( $context_post );
		}
		return rest_ensure_response( $data );
	}

	$types = link_ahead_post_types();
	if ( ! $types ) {
		return rest_ensure_response(
			array(
				'items' => array(),
				'more'  => false,
			)
		);
	}
	$search = trim( sanitize_text_field( (string) $request['search'] ) );
	$skip   = absint( $request['skip'] );
	$args   = array(
		'post_type'           => $types,
		'post_status'         => array( 'future', 'pending', 'draft' ),
		'posts_per_page'      => 2 * LINK_AHEAD_PICKER_LIMIT + 1,
		'orderby'             => 'date',
		'order'               => 'DESC',
		'ignore_sticky_posts' => true,
		'lang'                => '',
	);
	if ( '' !== $search ) {
		$args['s']              = $search;
		$args['search_columns'] = array( 'post_title' );
	}
	$query = new WP_Query( $args );
	$posts = array();
	foreach ( $query->posts as $post ) {
		if ( $post instanceof WP_Post && $post->ID !== $skip && current_user_can( 'edit_post', $post->ID ) ) {
			$posts[ $post->ID ] = $post;
		}
	}

	// "123" or "#123" also finds the post with that ID.
	$number = ltrim( $search, '#' );
	if ( '' !== $number && ctype_digit( $number ) ) {
		$by_id = get_post( (int) $number );
		if ( $by_id && $by_id->ID !== $skip && in_array( $by_id->post_type, $types, true ) && in_array( $by_id->post_status, $args['post_status'], true ) && current_user_can( 'edit_post', $by_id->ID ) ) {
			$posts = array( $by_id->ID => $by_id ) + $posts;
		}
	}

	$posts = array_values( $posts );
	usort( $posts, 'link_ahead_rest_order' );
	$more  = count( $posts ) > LINK_AHEAD_PICKER_LIMIT || $query->found_posts > 2 * LINK_AHEAD_PICKER_LIMIT + 1;
	$items = array_map( 'link_ahead_rest_item', array_slice( $posts, 0, LINK_AHEAD_PICKER_LIMIT ) );

	return rest_ensure_response(
		array(
			'items' => $items,
			'more'  => $more,
		)
	);
}
