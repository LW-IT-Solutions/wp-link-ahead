/**
 * Link Ahead – rich-text format for the block editor.
 *
 * Marks the selected text as a placeholder link to a post that is not
 * published yet: <a class="link-ahead" data-link-ahead="123">text</a>.
 * The front end turns it into a real link once the target is published.
 * Targets come from the plugin's own REST route link-ahead/v1/targets on this site.
 */
( function ( wp ) {
	'use strict';

	var el = wp.element.createElement;
	var useState = wp.element.useState;
	var useEffect = wp.element.useEffect;
	var useRef = wp.element.useRef;
	var Fragment = wp.element.Fragment;
	var __ = wp.i18n.__;
	var _n = wp.i18n._n;
	var sprintf = wp.i18n.sprintf;
	var richText = wp.richText;
	var components = wp.components;
	var RichTextToolbarButton = wp.blockEditor.RichTextToolbarButton;
	var apiFetch = wp.apiFetch;
	var addQueryArgs = wp.url.addQueryArgs;
	var speak = wp.a11y && wp.a11y.speak ? wp.a11y.speak : function () {};

	var NAME = 'link-ahead/placeholder';
	var ROUTE = '/link-ahead/v1/targets';

	var settings = {
		title: __( 'Link Ahead', 'link-ahead' ),
		tagName: 'a',
		className: 'link-ahead',
		// Like core/link: not offered inside buttons and navigation links, where a second anchor would be invalid.
		interactive: true,
		attributes: {
			postId: 'data-link-ahead',
		},
		edit: Edit,
	};

	/** "in 4 days" for a scheduled post, from its date in UTC; empty for anything else. */
	function relative( item ) {
		if ( ! item || 'future' !== item.status || ! item.date_gmt ) {
			return '';
		}
		var diff = Date.parse( item.date_gmt ) - Date.now();
		if ( isNaN( diff ) ) {
			return '';
		}
		if ( diff <= 0 ) {
			return __( 'missed schedule', 'link-ahead' );
		}
		var minutes = Math.max( 1, Math.round( diff / 60000 ) );
		if ( minutes < 60 ) {
			/* translators: %d: number of minutes until publication. */
			return sprintf( _n( 'in %d minute', 'in %d minutes', minutes, 'link-ahead' ), minutes );
		}
		var hours = Math.round( minutes / 60 );
		if ( hours < 48 ) {
			/* translators: %d: number of hours until publication. */
			return sprintf( _n( 'in %d hour', 'in %d hours', hours, 'link-ahead' ), hours );
		}
		var days = Math.round( hours / 24 );
		/* translators: %d: number of days until publication. */
		return sprintf( _n( 'in %d day', 'in %d days', days, 'link-ahead' ), days );
	}

	/** The title with the search term marked. */
	function marked( title, term ) {
		var needle = String( term || '' ).trim().toLowerCase();
		var at = needle ? title.toLowerCase().indexOf( needle ) : -1;
		if ( at < 0 ) {
			return el( 'strong', null, title );
		}
		return el(
			'strong',
			null,
			title.slice( 0, at ),
			el( 'mark', { className: 'link-ahead-hit' }, title.slice( at, at + needle.length ) ),
			title.slice( at + needle.length )
		);
	}

	/** Arrow keys, Home and End move between the search field and the results. */
	function moveFocus( event ) {
		var keys = [ 'ArrowDown', 'ArrowUp', 'Home', 'End' ];
		if ( keys.indexOf( event.key ) < 0 ) {
			return;
		}
		var items = Array.prototype.slice.call( event.currentTarget.querySelectorAll( '.link-ahead-picker__item' ) );
		var at = items.indexOf( event.target.ownerDocument.activeElement );
		if ( ! items.length || ( at < 0 && ( 'Home' === event.key || 'End' === event.key ) ) ) {
			return; // Home and End keep their meaning inside the search field.
		}
		var next;
		if ( 'Home' === event.key ) {
			next = 0;
		} else if ( 'End' === event.key ) {
			next = items.length - 1;
		} else {
			next = 'ArrowDown' === event.key ? at + 1 : at - 1;
		}
		event.preventDefault();
		if ( next < 0 ) {
			var field = event.currentTarget.querySelector( 'input' );
			if ( field ) {
				field.focus();
			}
			return;
		}
		items[ Math.min( items.length - 1, next ) ].focus();
	}

	function titleOf( item ) {
		return ( item && item.title ) || __( '(no title)', 'link-ahead' );
	}

	function currentPostId() {
		var editor = wp.data && wp.data.select( 'core/editor' );
		return editor && editor.getCurrentPostId ? editor.getCurrentPostId() || 0 : 0;
	}

	function search( term ) {
		var exclude = currentPostId();
		return apiFetch( {
			path: addQueryArgs( ROUTE, {
				search: term || undefined,
				skip: exclude || undefined,
			} ),
		} );
	}

	function fetchOne( id ) {
		var post = currentPostId();
		return apiFetch( {
			path: addQueryArgs( ROUTE, {
				include: String( id ),
				context_post: post || undefined,
			} ),
		} ).then( function ( data ) {
			return data && data.items && data.items[ 0 ] ? data.items[ 0 ] : null;
		} );
	}

	/** True if a format of this type lies in the selection. */
	function selectionHas( value, type ) {
		for ( var i = value.start; i < value.end; i++ ) {
			var formats = value.formats[ i ] || [];
			for ( var j = 0; j < formats.length; j++ ) {
				if ( formats[ j ].type === type ) {
					return true;
				}
			}
		}
		return false;
	}

	/**
	 * Start and end of the placeholder around the caret or selection, so that
	 * "Remove" clears the whole placeholder and not only the selected letters.
	 */
	function placeholderRange( value ) {
		function has( index ) {
			var formats = value.formats[ index ] || [];
			return formats.some( function ( format ) {
				return format.type === NAME;
			} );
		}
		var start = value.start;
		var end = value.end;
		if ( start === end && ! has( start ) && start > 0 && has( start - 1 ) ) {
			start -= 1;
		}
		while ( start > 0 && has( start - 1 ) ) {
			start -= 1;
		}
		while ( end < value.text.length && has( end ) ) {
			end += 1;
		}
		return [ start, end ];
	}

	/** Short preview of the text that becomes the placeholder. */
	function selectedText( value, range ) {
		var text = String( value.text || '' ).slice( range[ 0 ], range[ 1 ] ).replace( /\s+/g, ' ' ).trim();
		return text.length > 60 ? text.slice( 0, 57 ) + '…' : text;
	}

	function StatusLine( props ) {
		var item = props.item;
		var soon = relative( item );
		return el(
			'span',
			{ className: 'link-ahead-picker__meta' },
			el( 'span', { className: 'link-ahead-status is-' + ( item.status || item.key ) }, item.status_label ),
			soon ? el( 'span', { className: 'link-ahead-soon' }, soon ) : null,
			item.type ? el( 'span', { className: 'link-ahead-type' }, item.type ) : null,
			item.language ? el( 'span', { className: 'link-ahead-type link-ahead-lang' }, item.language ) : null
		);
	}

	function Picker( props ) {
		var termState = useState( '' );
		var term = termState[ 0 ];
		var setTerm = termState[ 1 ];
		var resultState = useState( null );
		var results = resultState[ 0 ];
		var setResults = resultState[ 1 ];
		var moreState = useState( false );
		var more = moreState[ 0 ];
		var setMore = moreState[ 1 ];
		var busyState = useState( true );
		var busy = busyState[ 0 ];
		var setBusy = busyState[ 1 ];
		var errorState = useState( false );
		var failed = errorState[ 0 ];
		var setFailed = errorState[ 1 ];

		useEffect(
			function () {
				var stale = false;
				setBusy( true );
				var timer = setTimeout(
					function () {
						search( term.trim() )
							.then( function ( data ) {
								if ( stale ) {
									return;
								}
								var items = data && data.items ? data.items : [];
								setResults( items );
								setMore( !! ( data && data.more ) );
								setFailed( false );
								setBusy( false );
								speak(
									items.length
										? /* translators: %d: number of posts found. */
										  sprintf( _n( '%d post found.', '%d posts found.', items.length, 'link-ahead' ), items.length )
										: __( 'No unpublished posts found.', 'link-ahead' )
								);
							} )
							.catch( function () {
								if ( ! stale ) {
									setResults( [] );
									setFailed( true );
									setBusy( false );
								}
							} );
					},
					term ? 250 : 0
				);
				return function () {
					stale = true;
					clearTimeout( timer );
				};
			},
			[ term ]
		);

		var list;
		if ( null === results ) {
			list = el( 'div', { className: 'link-ahead-picker__loading' }, el( components.Spinner ) );
		} else if ( failed ) {
			list = el(
				components.Notice,
				{ status: 'error', isDismissible: false, className: 'link-ahead-notice' },
				__( 'The posts could not be loaded. Check the connection and type again.', 'link-ahead' )
			);
		} else if ( ! results.length ) {
			list = el(
				'div',
				{ className: 'link-ahead-picker__empty' },
				el( 'span', { className: 'dashicons dashicons-calendar-alt', 'aria-hidden': 'true' } ),
				el(
					'span',
					null,
					term ? __( 'No unpublished posts found.', 'link-ahead' ) : __( 'There are no scheduled posts, drafts or pending posts yet.', 'link-ahead' ),
					' ',
					__( 'For a published post, use the normal link button.', 'link-ahead' )
				)
			);
		} else {
			list = el(
				'ul',
				{ className: 'link-ahead-picker__list', 'aria-busy': busy ? 'true' : 'false', 'aria-label': __( 'Unpublished posts', 'link-ahead' ) },
				results.map( function ( item ) {
					return el(
						'li',
						{ key: item.id },
						el(
							components.Button,
							{
								className: 'link-ahead-picker__item',
								onClick: function () {
									props.onSelect( item );
								},
							},
							marked( titleOf( item ), term ),
							el( StatusLine, { item: item } )
						)
					);
				} )
			);
		}

		return el(
			'div',
			{ className: 'link-ahead-picker', onKeyDown: moveFocus },
			props.selection
				? el(
						'p',
						{ className: 'link-ahead-popover__lead' },
						/* translators: %s: the selected words. */
						sprintf( __( 'Link “%s” to a post that is not published yet.', 'link-ahead' ), props.selection )
				  )
				: null,
			props.hasLink
				? el(
						components.Notice,
						{ status: 'warning', isDismissible: false, className: 'link-ahead-notice' },
						__( 'The selection already contains a normal link. It is replaced by the placeholder.', 'link-ahead' )
				  )
				: null,
			el( components.TextControl, {
				label: __( 'Find a scheduled or draft post', 'link-ahead' ),
				help: __( 'Searches the titles of scheduled, draft and pending posts of all public types, or a post ID. Arrow keys move through the results.', 'link-ahead' ),
				type: 'search',
				value: term,
				onChange: setTerm,
				autoComplete: 'off',
				__nextHasNoMarginBottom: true,
				__next40pxDefaultSize: true,
			} ),
			el( 'div', { className: 'link-ahead-picker__busy', 'aria-hidden': 'true' }, busy && null !== results ? el( components.Spinner ) : null ),
			list,
			more && results && results.length
				? el( 'p', { className: 'link-ahead-picker__more' }, __( 'More posts match. Type more of the title to narrow the list.', 'link-ahead' ) )
				: null,
			props.onCancel
				? el(
						'div',
						{ className: 'link-ahead-popover__actions' },
						el( components.Button, { variant: 'tertiary', onClick: props.onCancel }, __( 'Cancel', 'link-ahead' ) )
				  )
				: null
		);
	}

	function Current( props ) {
		var itemState = useState( null );
		var item = itemState[ 0 ];
		var setItem = itemState[ 1 ];

		useEffect(
			function () {
				var stale = false;
				setItem( null );
				fetchOne( props.postId )
					.then( function ( found ) {
						if ( ! stale ) {
							setItem( found || false );
						}
					} )
					.catch( function () {
						if ( ! stale ) {
							setItem( false );
						}
					} );
				return function () {
					stale = true;
				};
			},
			[ props.postId ]
		);

		var body;
		if ( null === item ) {
			body = el( components.Spinner );
		} else if ( ! item ) {
			body = el(
				'p',
				null,
				sprintf(
					/* translators: %s: post ID. */
					__( 'Target #%s could not be loaded. The text stays unlinked until the placeholder points to a published post.', 'link-ahead' ),
					props.postId
				)
			);
		} else {
			var soon = relative( item );
			body = el(
				'div',
				{ className: 'link-ahead-current__target' },
				el( 'p', { className: 'link-ahead-popover__lead' }, __( 'This text is a placeholder for:', 'link-ahead' ) ),
				el(
					'p',
					null,
					/* translators: %s: post ID. */
					el( 'strong', null, item.title ? item.title : sprintf( __( 'Post #%s', 'link-ahead' ), props.postId ) ),
					el( 'br' ),
					el( 'span', { className: 'link-ahead-status is-' + ( item.status || item.key ) }, item.status_label ),
					soon ? el( 'span', { className: 'link-ahead-soon' }, soon ) : null
				),
				item.hint ? el( 'p', { className: 'link-ahead-current__hint' }, item.hint ) : null,
				item.edit_link
					? el( components.ExternalLink, { href: item.edit_link, className: 'link-ahead-current__edit' }, __( 'Edit the target', 'link-ahead' ) )
					: null
			);
		}

		return el(
			'div',
			{ className: 'link-ahead-current' },
			body,
			el(
				'div',
				{ className: 'link-ahead-popover__actions' },
				item && item.link
					? el(
							components.Button,
							{
								variant: 'primary',
								onClick: function () {
									props.onConvert( item.link );
								},
							},
							__( 'Turn into a normal link', 'link-ahead' )
					  )
					: null,
				el( components.Button, { variant: 'secondary', onClick: props.onChange }, __( 'Change target', 'link-ahead' ) ),
				el( components.Button, { variant: 'tertiary', isDestructive: true, onClick: props.onRemove }, __( 'Remove Link Ahead', 'link-ahead' ) )
			)
		);
	}

	function Edit( props ) {
		var openState = useState( false );
		var isOpen = openState[ 0 ];
		var setOpen = openState[ 1 ];
		var modeState = useState( 'view' );
		var mode = modeState[ 0 ];
		var setMode = modeState[ 1 ];
		var opened = useRef( null );
		var anchor = richText.useAnchor( {
			editableContentElement: props.contentRef.current,
			settings: settings,
		} );
		var canApply = props.isActive || ! richText.isCollapsed( props.value );
		var editing = !! ( props.isActive && props.activeAttributes.postId );

		function close() {
			setOpen( false );
			setMode( 'view' );
		}

		/** Placeholder over the whole placeholder (when changing it) or the selection, without a normal link inside. */
		function place( id ) {
			var r = editing ? placeholderRange( props.value ) : [ props.value.start, props.value.end ];
			var value = richText.removeFormat( props.value, NAME, r[ 0 ], r[ 1 ] );
			value = richText.removeFormat( value, 'core/link', r[ 0 ], r[ 1 ] );
			value = richText.applyFormat( value, { type: NAME, attributes: { postId: String( id ) } }, r[ 0 ], r[ 1 ] );
			props.onChange( value );
			speak( __( 'Placeholder link set. It turns into a link when the target is published.', 'link-ahead' ) );
			close();
		}

		if ( isOpen && null === opened.current ) {
			opened.current = selectedText( props.value, editing ? placeholderRange( props.value ) : [ props.value.start, props.value.end ] );
		}
		if ( ! isOpen ) {
			opened.current = null;
		}

		return el(
			Fragment,
			null,
			el( RichTextToolbarButton, {
				icon: 'calendar-alt',
				title: __( 'Link Ahead', 'link-ahead' ),
				onClick: function () {
					setMode( 'view' );
					setOpen( true );
				},
				isActive: props.isActive,
				isDisabled: ! canApply,
			} ),
			isOpen &&
				el(
					components.Popover,
					{
						anchor: anchor,
						placement: 'bottom',
						onClose: close,
						className: 'link-ahead-popover',
						focusOnMount: 'firstElement',
					},
					editing && 'view' === mode
						? el( Current, {
								postId: props.activeAttributes.postId,
								onChange: function () {
									setMode( 'change' );
								},
								onConvert: function ( url ) {
									var r = placeholderRange( props.value );
									var value = richText.removeFormat( props.value, NAME, r[ 0 ], r[ 1 ] );
									value = richText.applyFormat( value, { type: 'core/link', attributes: { url: url } }, r[ 0 ], r[ 1 ] );
									props.onChange( value );
									speak( __( 'The placeholder is now a normal link.', 'link-ahead' ) );
									close();
								},
								onRemove: function () {
									var r = placeholderRange( props.value );
									props.onChange( richText.removeFormat( props.value, NAME, r[ 0 ], r[ 1 ] ) );
									speak( __( 'Placeholder removed. The text stays.', 'link-ahead' ) );
									close();
								},
						  } )
						: el( Picker, {
								selection: opened.current,
								hasLink: selectionHas( props.value, 'core/link' ),
								onSelect: function ( item ) {
									place( item.id );
								},
								onCancel: editing
									? function () {
											setMode( 'view' );
									  }
									: null,
						  } )
				)
		);
	}

	richText.registerFormatType( NAME, settings );
} )( window.wp );
