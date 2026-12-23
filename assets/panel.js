/**
 * Link Ahead – panel in the post editor sidebar and a check before publishing.
 *
 * Lists the placeholders of the post with the state of their target, and the
 * posts that already wait for this post. Reads the content in the browser and
 * asks only the plugin's own REST route on this site (link-ahead/v1/targets).
 */
( function ( wp ) {
	'use strict';

	var editorApi = wp.editor || {};
	var legacy = wp.editPost || {};
	var DocumentPanel = editorApi.PluginDocumentSettingPanel || legacy.PluginDocumentSettingPanel;
	var PrePublishPanel = editorApi.PluginPrePublishPanel || legacy.PluginPrePublishPanel;
	if ( ! wp.plugins || ! DocumentPanel ) {
		return;
	}

	var el = wp.element.createElement;
	var useState = wp.element.useState;
	var useEffect = wp.element.useEffect;
	var Fragment = wp.element.Fragment;
	var useSelect = wp.data.useSelect;
	var __ = wp.i18n.__;
	var _n = wp.i18n._n;
	var sprintf = wp.i18n.sprintf;
	var components = wp.components;
	var apiFetch = wp.apiFetch;
	var addQueryArgs = wp.url.addQueryArgs;
	var config = window.linkAheadPanel || {};

	/** Placeholders in the stored markup: anchors and shortcodes, in order of appearance. */
	function placeholdersIn( content ) {
		var found = [];
		var text = String( content || '' );
		var anchors = /<a\b[^>]*\bdata-link-ahead="(\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
		var shortcodes = /\[link_ahead\b[^\]]*\bid=["']?(\d+)["']?[^\]]*\]([\s\S]*?)\[\/link_ahead\]/gi;
		var match;
		while ( ( match = anchors.exec( text ) ) ) {
			found.push( { id: parseInt( match[ 1 ], 10 ), text: match[ 2 ], at: match.index } );
		}
		while ( ( match = shortcodes.exec( text ) ) ) {
			if ( '[' === text.charAt( match.index - 1 ) ) {
				continue; // [[link_ahead]] prints as text.
			}
			found.push( { id: parseInt( match[ 1 ], 10 ), text: match[ 2 ], at: match.index } );
		}
		found.sort( function ( a, b ) {
			return a.at - b.at;
		} );
		var scratch = document.createElement( 'div' );
		return found.map( function ( item ) {
			scratch.innerHTML = item.text.replace( /<[^>]*>/g, '' );
			return { id: item.id, text: scratch.textContent.trim() };
		} );
	}

	/** Content of the post, read only while the panel is open. */
	function useContent( active ) {
		return useSelect(
			function ( select ) {
				return active ? select( 'core/editor' ).getEditedPostContent() : '';
			},
			[ active ]
		);
	}

	/** States of the targets, fetched after the content has been still for a moment. */
	function useStates( ids, postId, incoming ) {
		var key = ids.join( ',' ) + '|' + postId + '|' + ( incoming ? 1 : 0 );
		var state = useState( { key: '', items: {}, incoming: null, failed: false } );
		var data = state[ 0 ];
		var setData = state[ 1 ];
		useEffect(
			function () {
				if ( ! ids.length && ! incoming ) {
					setData( { key: key, items: {}, incoming: null, failed: false } );
					return undefined;
				}
				var stale = false;
				var timer = setTimeout( function () {
					apiFetch( {
						path: addQueryArgs( '/link-ahead/v1/targets', {
							include: ids.length ? ids.join( ',' ) : undefined,
							context_post: postId || undefined,
							incoming: incoming ? 1 : undefined,
						} ),
					} )
						.then( function ( response ) {
							if ( stale ) {
								return;
							}
							var byId = {};
							( response.items || [] ).forEach( function ( item ) {
								byId[ item.id ] = item;
							} );
							setData( { key: key, items: byId, incoming: response.incoming || null, failed: false } );
						} )
						.catch( function () {
							if ( ! stale ) {
								setData( { key: key, items: {}, incoming: null, failed: true } );
							}
						} );
				}, 600 );
				return function () {
					stale = true;
					clearTimeout( timer );
				};
			},
			[ key ]
		);
		return data;
	}

	function uniqueIds( list ) {
		var seen = {};
		return list
			.map( function ( item ) {
				return item.id;
			} )
			.filter( function ( id ) {
				if ( seen[ id ] ) {
					return false;
				}
				seen[ id ] = true;
				return true;
			} );
	}

	function Badge( props ) {
		var item = props.item;
		return el( 'span', { className: 'link-ahead-status is-' + ( item.status || item.key ) }, item.status_label );
	}

	function Row( props ) {
		var item = props.item;
		/* translators: %s: post ID. */
		var target = item ? item.title || sprintf( __( 'Post #%s', 'link-ahead' ), props.id ) : '…';
		return el(
			'li',
			{ className: 'link-ahead-panel__row is-' + ( item ? item.group : 'loading' ) },
			/* translators: %s: link text of the placeholder, in quotation marks. */
			el( 'span', { className: 'link-ahead-panel__text' }, sprintf( __( '“%s”', 'link-ahead' ), props.text || '…' ) ),
			el(
				'span',
				{ className: 'link-ahead-panel__target' },
				'→ ',
				item && item.edit_link ? el( components.ExternalLink, { href: item.edit_link }, target ) : target
			),
			item ? el( Badge, { item: item } ) : el( components.Spinner ),
			item && item.hint ? el( 'span', { className: 'link-ahead-panel__hint' }, item.hint ) : null
		);
	}

	function Summary( props ) {
		var counts = { linked: 0, waiting: 0, attention: 0 };
		props.list.forEach( function ( p ) {
			var item = props.items[ p.id ];
			if ( item && counts.hasOwnProperty( item.group ) ) {
				counts[ item.group ]++;
			}
		} );
		return el(
			'p',
			{ className: 'link-ahead-panel__summary' },
			sprintf(
				/* translators: 1: number of placeholders, 2: linked, 3: waiting, 4: need attention. */
				_n(
					'%1$d placeholder: %2$d linked, %3$d waiting, %4$d need attention.',
					'%1$d placeholders: %2$d linked, %3$d waiting, %4$d need attention.',
					props.list.length,
					'link-ahead'
				),
				props.list.length,
				counts.linked,
				counts.waiting,
				counts.attention
			)
		);
	}

	function Incoming( props ) {
		if ( ! props.items || ! props.items.length ) {
			return null;
		}
		return el(
			'div',
			{ className: 'link-ahead-panel__incoming' },
			el(
				'p',
				null,
				el(
					'strong',
					null,
					sprintf(
						/* translators: %d: number of posts. */
						_n( '%d post links to this one with Link Ahead', '%d posts link to this one with Link Ahead', props.items.length, 'link-ahead' ),
						props.items.length
					)
				)
			),
			el(
				'ul',
				null,
				props.items.map( function ( item ) {
					return el(
						'li',
						{ key: item.id },
						item.edit_link ? el( components.ExternalLink, { href: item.edit_link }, item.title || '#' + item.id ) : item.title || '#' + item.id,
						' ',
						el( 'span', { className: 'link-ahead-type' }, item.status_label )
					);
				} )
			),
			el( 'p', { className: 'link-ahead-panel__hint' }, __( 'Their placeholders turn into links when this post is published.', 'link-ahead' ) )
		);
	}

	function PanelBody() {
		var postId = useSelect( function ( select ) {
			return select( 'core/editor' ).getCurrentPostId();
		}, [] );
		var content = useContent( true );
		var list = placeholdersIn( content );
		var ids = uniqueIds( list );
		var data = useStates( ids, postId, true );

		return el(
			'div',
			{ className: 'link-ahead-panel' },
			data.failed
				? el( components.Notice, { status: 'error', isDismissible: false, className: 'link-ahead-notice' }, __( 'The states of the targets could not be loaded.', 'link-ahead' ) )
				: null,
			list.length
				? el(
						Fragment,
						null,
						el( Summary, { list: list, items: data.items } ),
						el(
							'ul',
							{ className: 'link-ahead-panel__list' },
							list.map( function ( p, i ) {
								return el( Row, { key: i + '-' + p.id, id: p.id, text: p.text, item: data.items[ p.id ] } );
							} )
						)
				  )
				: el(
						'p',
						{ className: 'link-ahead-panel__empty' },
						__( 'No placeholders in this post yet. Select words and choose Link Ahead in the arrow menu of the formatting toolbar.', 'link-ahead' )
				  ),
			el( Incoming, { items: data.incoming } ),
			config.reportUrl
				? el( 'p', null, el( 'a', { href: config.reportUrl }, __( 'All placeholders of the site: Tools → Link Ahead', 'link-ahead' ) ) )
				: null
		);
	}

	function Panel() {
		return el(
			DocumentPanel,
			{ name: 'link-ahead-panel', title: __( 'Link Ahead', 'link-ahead' ), className: 'link-ahead-document-panel' },
			el( PanelBody )
		);
	}

	/** Before publishing: names the placeholders whose target will not turn into a link on its own. */
	function PrePublishCheck() {
		var open = useSelect( function ( select ) {
			var editor = select( 'core/editor' );
			if ( ! editor.isPublishSidebarOpened ) {
				editor = select( 'core/edit-post' ); // WordPress 6.5 keeps this state in the edit-post store.
			}
			return editor && editor.isPublishSidebarOpened ? editor.isPublishSidebarOpened() : false;
		}, [] );
		var postId = useSelect( function ( select ) {
			return select( 'core/editor' ).getCurrentPostId();
		}, [] );
		var content = useContent( open );
		var list = open ? placeholdersIn( content ) : [];
		var data = useStates( uniqueIds( list ), postId, false );
		var problems = list.filter( function ( p ) {
			var item = data.items[ p.id ];
			return item && 'attention' === item.group;
		} );
		if ( ! open || ! problems.length || ! PrePublishPanel ) {
			return null;
		}
		return el(
			PrePublishPanel,
			{
				title: sprintf(
					/* translators: %d: number of placeholders. */
					_n( 'Link Ahead: %d placeholder needs attention', 'Link Ahead: %d placeholders need attention', problems.length, 'link-ahead' ),
					problems.length
				),
				initialOpen: true,
				className: 'link-ahead-prepublish',
			},
			el( 'p', null, __( 'These words stay plain text for visitors until their target is scheduled or published.', 'link-ahead' ) ),
			el(
				'ul',
				{ className: 'link-ahead-panel__list' },
				problems.map( function ( p, i ) {
					return el( Row, { key: i + '-' + p.id, id: p.id, text: p.text, item: data.items[ p.id ] } );
				} )
			)
		);
	}

	wp.plugins.registerPlugin( 'link-ahead', {
		render: function () {
			return el( Fragment, null, el( Panel ), el( PrePublishCheck ) );
		},
		icon: 'calendar-alt',
	} );
} )( window.wp );
