package com.grash.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.EqualsAndHashCode;
import lombok.Getter;

import java.util.List;

@Getter
@EqualsAndHashCode(callSuper = true)
public class InvitationResponse extends SuccessResponse {

    @Schema(description = "Links to pass on by hand. Empty when the invitations were emailed")
    private final List<InvitationLink> links;

    public InvitationResponse(List<InvitationLink> links) {
        super(true, "Users have been invited");
        this.links = links;
    }
}
