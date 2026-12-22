package com.grash.dto;

/** A link that lets one address join with one role until it expires. */
public record InvitationLink(String email, String url) {
}
